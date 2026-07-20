#!/usr/bin/env bash
# autocell → Alibaba Cloud ECS (Qwen Hackathon proof of deployment)
#
# Backend Docker image on ECS; every model call goes to Qwen Cloud (DashScope intl).
# Never bakes DASHSCOPE_API_KEY into the image — injected at `docker run -e` only.
#
# Usage (existing box):
#   set -a; source .env; set +a
#   export ECS_HOST=<public-ip>
#   bash deploy/deploy.sh
#
# Optional:
#   ECS_USER=ubuntu          (default)
#   ECS_SSH_KEY=~/.ssh/id_ed25519
#   IMAGE_TAG=autocell:ecs
#   SKIP_ARCHIVE=1           skip scp of .society/
#   CREATE=1                 create a cheap ECS via aliyun CLI, then deploy
#     RegionId=ap-southeast-1 InstanceType=ecs.t6-c1m2.large
#
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

ECS_USER="${ECS_USER:-ubuntu}"
ECS_SSH_KEY="${ECS_SSH_KEY:-$HOME/.ssh/id_ed25519}"
IMAGE_TAG="${IMAGE_TAG:-autocell:ecs}"
REGION="${RegionId:-ap-southeast-1}"
INSTANCE_TYPE="${InstanceType:-ecs.t6-c1m2.large}"

if [ -f .env ]; then set -a; # shellcheck disable=SC1091
  source .env; set +a; fi

die() { echo "error: $*" >&2; exit 1; }

need_key() {
  [ -n "${DASHSCOPE_API_KEY:-}" ] || die "DASHSCOPE_API_KEY unset — source .env or export it (never commit it)"
}

ssh_opts=(-o StrictHostKeyChecking=accept-new -o ConnectTimeout=20)
[ -f "$ECS_SSH_KEY" ] && ssh_opts+=(-i "$ECS_SSH_KEY")

remote() { ssh "${ssh_opts[@]}" "${ECS_USER}@${ECS_HOST}" "$@"; }
copy()  { scp "${ssh_opts[@]}" "$@"; }

create_ecs() {
  command -v aliyun >/dev/null || die "aliyun CLI missing — brew install aliyun-cli  (or set ECS_HOST to an existing box)"
  aliyun configure get --profile default >/dev/null 2>&1 \
    || [ -n "${ALIBABA_CLOUD_ACCESS_KEY_ID:-}" ] \
    || die "no aliyun credentials — run: aliyun configure   or export ALIBABA_CLOUD_ACCESS_KEY_ID / ALIBABA_CLOUD_ACCESS_KEY_SECRET"

  echo "→ creating ECS in $REGION ($INSTANCE_TYPE) …"
  # Prefer an existing key pair named autocell; otherwise print what to create.
  local key_name="${ECS_KEY_PAIR:-autocell}"
  if ! aliyun ecs DescribeKeyPairs --RegionId "$REGION" --KeyPairName "$key_name" 2>/dev/null | grep -q KeyPairName; then
    die "SSH key pair '$key_name' not in $REGION. Create it in the console (or: aliyun ecs ImportKeyPair) then re-run with CREATE=1 ECS_KEY_PAIR=$key_name"
  fi

  # Pick first available Ubuntu 22.04 image + default VPC/vswitch/SG in the region.
  local image_id
  image_id=$(aliyun ecs DescribeImages --RegionId "$REGION" --ImageOwnerAlias System \
    --ImageName "ubuntu_22_04_x64*" --PageSize 1 --output cols=ImageId --pager NextToken=NextToken,MaxItems=PageSize 2>/dev/null \
    | awk 'NR==2{print $1}')
  [ -n "$image_id" ] || image_id=$(aliyun ecs DescribeImages --RegionId "$REGION" --ImageOwnerAlias System \
    --query "Images.Image[?contains(ImageName,'ubuntu_22_04')].ImageId | [0]" --output tsv 2>/dev/null || true)
  [ -n "$image_id" ] || die "could not resolve Ubuntu 22.04 ImageId in $REGION"

  local sg_id vsw_id
  sg_id=$(aliyun ecs DescribeSecurityGroups --RegionId "$REGION" --PageSize 1 \
    --query 'SecurityGroups.SecurityGroup[0].SecurityGroupId' --output tsv 2>/dev/null || true)
  vsw_id=$(aliyun vpc DescribeVSwitches --RegionId "$REGION" --PageSize 1 \
    --query 'VSwitches.VSwitch[0].VSwitchId' --output tsv 2>/dev/null || true)
  [ -n "$sg_id" ] && [ -n "$vsw_id" ] || die "need a VPC/vSwitch + security group in $REGION (create once in console, then re-run)"

  # Open 22 + 8000 on that SG (idempotent-ish)
  aliyun ecs AuthorizeSecurityGroup --RegionId "$REGION" --SecurityGroupId "$sg_id" \
    --IpProtocol tcp --PortRange 22/22 --SourceCidrIp 0.0.0.0/0 >/dev/null 2>&1 || true
  aliyun ecs AuthorizeSecurityGroup --RegionId "$REGION" --SecurityGroupId "$sg_id" \
    --IpProtocol tcp --PortRange 8000/8000 --SourceCidrIp 0.0.0.0/0 >/dev/null 2>&1 || true

  local userdata
  userdata=$(base64 <<'UD'
#!/bin/bash
apt-get update -y
apt-get install -y docker.io git
systemctl enable --now docker
usermod -aG docker ubuntu || true
UD
)

  local out instance_id
  out=$(aliyun ecs RunInstances --RegionId "$REGION" \
    --ImageId "$image_id" \
    --InstanceType "$INSTANCE_TYPE" \
    --SecurityGroupId "$sg_id" \
    --VSwitchId "$vsw_id" \
    --KeyPairName "$key_name" \
    --InstanceName autocell \
    --InternetMaxBandwidthOut 5 \
    --UserData "$userdata" \
    --Amount 1)
  instance_id=$(echo "$out" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('InstanceIdSets',{}).get('InstanceIdSet',[''])[0])" 2>/dev/null \
    || echo "$out" | sed -n 's/.*"i-[^"]*"/&/p' | head -1 | tr -d '",' | awk '{print $NF}')
  [ -n "$instance_id" ] || die "RunInstances failed: $out"
  echo "  instance: $instance_id — waiting for public IP …"

  local ip=""
  for _ in $(seq 1 60); do
    ip=$(aliyun ecs DescribeInstances --RegionId "$REGION" --InstanceIds "[\"$instance_id\"]" \
      --query 'Instances.Instance[0].PublicIpAddress.IpAddress[0]' --output tsv 2>/dev/null || true)
    [ -n "$ip" ] && [ "$ip" != "None" ] && break
    # some accounts use EIP association delay
    ip=$(aliyun ecs DescribeInstances --RegionId "$REGION" --InstanceIds "[\"$instance_id\"]" \
      --query 'Instances.Instance[0].EipAddress.IpAddress' --output tsv 2>/dev/null || true)
    [ -n "$ip" ] && [ "$ip" != "None" ] && break
    sleep 5
  done
  [ -n "$ip" ] && [ "$ip" != "None" ] || die "no public IP on $instance_id yet — check console, then: ECS_HOST=<ip> bash deploy/deploy.sh"
  ECS_HOST="$ip"
  echo "  public IP: $ECS_HOST"
  echo "→ waiting for SSH …"
  for _ in $(seq 1 60); do
    remote 'echo ok' >/dev/null 2>&1 && break
    sleep 5
  done
  remote 'echo ok' >/dev/null || die "SSH to $ECS_HOST failed — is your public key in key pair '$key_name'?"
}

deploy_remote() {
  [ -n "${ECS_HOST:-}" ] || die "ECS_HOST unset. Create a box (CREATE=1) or: export ECS_HOST=<ip>"
  need_key
  echo "→ deploying to ${ECS_USER}@${ECS_HOST}"

  remote 'sudo apt-get update -qq && sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq docker.io git >/dev/null
          sudo systemctl enable --now docker
          sudo usermod -aG docker "$USER" 2>/dev/null || true
          mkdir -p ~/autocell'

  echo "→ syncing repo (no .env / data / node_modules) …"
  rsync -az --delete \
    -e "ssh ${ssh_opts[*]}" \
    --exclude '.git' --exclude '.env' --exclude '.env.*' --exclude '.venv' \
    --exclude 'data' --exclude 'models' --exclude '.cache' --exclude 'web/node_modules' \
    --exclude 'web/dist' --exclude 'archive' --exclude '__pycache__' --exclude '*.pyc' \
    --exclude '.society_runs' \
    "$ROOT/" "${ECS_USER}@${ECS_HOST}:~/autocell/"

  if [ "${SKIP_ARCHIVE:-0}" != "1" ] && [ -d .society ]; then
    echo "→ syncing .society archives …"
    rsync -az -e "ssh ${ssh_opts[*]}" \
      --exclude '*.tmp' \
      "$ROOT/.society/" "${ECS_USER}@${ECS_HOST}:~/autocell/.society/"
  fi

  echo "→ building + running container (key at runtime only) …"
  # Pass key via a remote env file with 600 perms — never echo it back.
  remote "set -e
    cd ~/autocell
    umask 077
    printf 'DASHSCOPE_API_KEY=%s\n' $(printf %q "$DASHSCOPE_API_KEY") > .env.runtime
    sudo docker build -f deploy/Dockerfile -t $IMAGE_TAG .
    sudo docker rm -f autocell >/dev/null 2>&1 || true
    sudo docker run -d --name autocell --restart unless-stopped \
      -p 8000:8000 \
      --env-file .env.runtime \
      -v \"\$HOME/autocell/.society:/app/.society\" \
      $IMAGE_TAG
    rm -f .env.runtime
    sleep 2
    curl -sf http://127.0.0.1:8000/
  "

  echo
  echo "✓ live:  http://${ECS_HOST}:8000/"
  echo "  curl:  curl -s http://${ECS_HOST}:8000/"
  echo "  web:   cd web && echo \"VITE_API=http://${ECS_HOST}:8000\" > .env.local && npm run dev"
}

# ---- main ----
if [ "${CREATE:-0}" = "1" ]; then
  create_ecs
fi
deploy_remote
