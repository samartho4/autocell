"""
train.py — EDITABLE. This is the ONLY file the autoresearch agent edits.

Goal: MAXIMIZE `val_pearson` (the frozen metric in prepare.py) on held-out genes
the model never trained on. Everything here is fair game. The four surfaces are
marked inline:
    [FEATURES]      what goes into the network
    [ARCHITECTURE]  the network itself
    [LOSS]          the training objective (this is NOT the grade)
    [OPTIMIZATION]  optimizer / schedule / batching / stopping

You may NOT edit prepare.py (the frozen data harness AND the frozen metric).

Run:  python train.py            # trains, prints the summary block, saves a checkpoint
"""
import os
import time
from datetime import datetime

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F
from torch.utils.data import Dataset, DataLoader

from prepare import load_prepared, pearson_diff_corr, baseline_score  # FROZEN — do not modify

# ---------------- config (editable) ----------------
SEED = 23                 # must match a prepared split (python prepare.py --seed SEED)
HIDDEN_DIM = 32           # [ARCHITECTURE]
BATCH_SIZE = 12           # [OPTIMIZATION]
MAX_EPOCHS = 2000         # [OPTIMIZATION]
PATIENCE = 30             # [OPTIMIZATION]
LR = 4e-4                 # [OPTIMIZATION]
WEIGHT_DECAY = 1e-4       # [OPTIMIZATION]
L1_WEIGHT = 0.05          # [LOSS]
COS_WEIGHT = 2.5          # [LOSS]
DROPOUT = 0.15            # [ARCHITECTURE]
USE_CTRL_STATE = 0        # [FEATURES] 1 = concatenate control expression into the net
CTRL_FILM = 0             # [ARCHITECTURE] 1 = FiLM-gate hidden state from a control projection

device = torch.device("cuda" if torch.cuda.is_available()
                      else "mps" if torch.backends.mps.is_available() else "cpu")
np.random.seed(SEED)
torch.manual_seed(SEED)


# ---------------- [LOSS] training objective (editable; NOT the grade) ----------------
def loss_fn(pred, target, ctrl):
    # Enhanced: use DEG-weighted L1 loss to prioritize differentially expressed genes
    deg_mask = (target - ctrl).std(dim=0) > 1e-3  # Identify DEGs (high variance across samples)
    weighted_l1 = F.l1_loss(pred, target, reduction='none')
    weighted_l1 = (weighted_l1 * deg_mask.float()).mean()  # Only average over DEGs
    cos = 1 - F.cosine_similarity(pred - ctrl, target - ctrl, dim=1).mean()
    return L1_WEIGHT * weighted_l1 + COS_WEIGHT * cos


# ---------------- [ARCHITECTURE] the model ----------------
class VirtualCell(nn.Module):
    def __init__(self, expr_dim, emb_dim, hidden_dim):
        super().__init__()
        # [FEATURES] optionally feed the control state in; [ARCHITECTURE] optionally
        # FiLM-gate with it. Together this is the combined features+architecture move.
        in_dim = emb_dim + (expr_dim if USE_CTRL_STATE else 0)
        self.fc1 = nn.Linear(in_dim, hidden_dim)
        self.norm = nn.LayerNorm(hidden_dim)
        self.drop = nn.Dropout(DROPOUT)
        self.fc2 = nn.Linear(hidden_dim, expr_dim)
        self.film = None
        if USE_CTRL_STATE and CTRL_FILM:
            self.film = nn.Linear(expr_dim, 2 * hidden_dim)
        # Add residual connection from original pert_emb (if present) to final prediction
        self.residual_proj = nn.Linear(expr_dim, expr_dim) if USE_CTRL_STATE else None
        # Add a second intermediate layer for better representational capacity
        self.fc3 = nn.Linear(hidden_dim, hidden_dim)
        nn.init.zeros_(self.fc2.weight)
        nn.init.zeros_(self.fc2.bias)
        nn.init.zeros_(self.fc3.weight)
        nn.init.zeros_(self.fc3.bias)
        if self.residual_proj is not None:
            nn.init.zeros_(self.residual_proj.weight)
            nn.init.zeros_(self.residual_proj.bias)

    def forward(self, ctrl_expr, pert_emb):
        x = torch.cat([pert_emb, ctrl_expr], dim=-1) if USE_CTRL_STATE else pert_emb
        # Inject control expression as a conditional input to the network
        h = self.drop(F.gelu(self.norm(self.fc1(x))))
        # Inject control expression as a conditional input to the network
        h = self.drop(F.gelu(self.norm(self.fc1(x))))
        if self.film is not None:
            gamma, beta = self.film(ctrl_expr).chunk(2, dim=-1)
            h = h * (1 + torch.tanh(gamma)) + beta
        # Add residual from original pert_emb (if present) to final prediction
        residual = self.residual_proj(pert_emb) if self.residual_proj is not None else 0
        return ctrl_expr + self.fc2(h) + residual


# ---------------- data ----------------
class PerturbDataset(Dataset):
    def __init__(self, mean_ctrl, emb, y):
        self.ctrl = torch.tensor(mean_ctrl, dtype=torch.float32)
        self.emb = torch.tensor(emb, dtype=torch.float32)
        self.y = torch.tensor(y, dtype=torch.float32)

    def __len__(self):
        return len(self.emb)

    def __getitem__(self, i):
        return self.ctrl, self.emb[i], self.y[i]


def main():
    t0 = time.time()
    cache = load_prepared(SEED)
    expr_dim, emb_dim = cache["expr_dim"], cache["emb_dim"]
    mean_ctrl, mean_expr = cache["mean_ctrl"], cache["mean_expr"]

    train_ld = DataLoader(PerturbDataset(mean_ctrl, cache["emb_train"], cache["y_train"]),
                          batch_size=BATCH_SIZE, shuffle=True)
    val_ld = DataLoader(PerturbDataset(mean_ctrl, cache["emb_val"], cache["y_val"]),
                        batch_size=BATCH_SIZE, shuffle=False)

    model = VirtualCell(expr_dim, emb_dim, HIDDEN_DIM).to(device)
    # start at the baseline: predict mean_expr  (bias = mean_expr - mean_ctrl)
    with torch.no_grad():
        model.fc2.bias.copy_(torch.tensor(mean_expr - mean_ctrl, dtype=torch.float32))

    opt = torch.optim.AdamW(model.parameters(), lr=LR, weight_decay=WEIGHT_DECAY, amsgrad=True)
    sched = torch.optim.lr_scheduler.CosineAnnealingWarmRestarts(opt, T_0=20, T_mult=1, eta_min=1e-6)

    def val_pearson():
        model.eval()
        preds = []
        with torch.no_grad():
            for ctrl, emb, _ in val_ld:
                preds.append(model(ctrl.to(device), emb.to(device)).cpu().numpy())
        return pearson_diff_corr(np.concatenate(preds, 0), cache["y_val"], mean_ctrl)  # FROZEN grade

    best, best_epoch, patience = -1e9, 0, 0
    run = datetime.now().strftime("%Y%m%d_%H%M%S")
    os.makedirs("models", exist_ok=True)
    for epoch in range(MAX_EPOCHS):
        model.train()
        for ctrl, emb, y in train_ld:
            ctrl, emb, y = ctrl.to(device), emb.to(device), y.to(device)
            opt.zero_grad()
            loss_fn(model(ctrl, emb), y, ctrl).backward()
            opt.step()
        vp = val_pearson()
        sched.step(epoch)  # Use epoch index instead of val metric
        if vp > best:
            best, best_epoch, patience = vp, epoch, 0
            torch.save({"model_config": {"expr_dim": expr_dim, "emb_dim": emb_dim,
                                          "hidden_dim": HIDDEN_DIM},
                        "model_state_dict": model.state_dict(), "hvg": cache["hvg"]},
                       f"models/model_{run}.pth")
        else:
            patience += 1
            if patience >= PATIENCE:
                break

    baseline = baseline_score(cache)
    n_params = sum(p.numel() for p in model.parameters())
    print("---")
    print(f"val_pearson:       {best:.6f}")
    print(f"baseline_pearson:  {baseline:.6f}")
    print(f"delta_vs_baseline: {best - baseline:+.6f}")
    print(f"best_epoch:        {best_epoch}")
    print(f"num_params:        {n_params}")
    print(f"total_seconds:     {time.time() - t0:.1f}")
    print(f"seed:              {SEED}")


if __name__ == "__main__":
    main()
