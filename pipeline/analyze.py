"""Within-person, cross-person and calibration accuracy of CSP + LDA on EEGMMIDB imagery."""
import json
from pathlib import Path

import mne
import numpy as np
from mne.channels.layout import _find_topomap_coords
from scipy.linalg import eigh
from scipy.stats import binom, wilcoxon
from sklearn.discriminant_analysis import LinearDiscriminantAnalysis
from sklearn.model_selection import StratifiedKFold

ROOT = Path(__file__).resolve().parents[1]
N_FILTERS = 4
CALIB = [0, 4, 10, 20, 30]
TEST = 14
REPEATS = 10


def csp(C, y):
    return csp_from_means(C[y == 0].mean(0), C[y == 1].mean(0))


def csp_from_means(a, b):
    vals, vecs = eigh(a, a + b)
    order = np.argsort(np.abs(vals - 0.5))[::-1][:N_FILTERS]
    return vecs[:, order]


def features(C, W):
    return np.log(np.einsum("ci,ncd,di->ni", W, C, W))


def fit_predict(Ctr, ytr, Cte):
    W = csp(Ctr, ytr)
    lda = LinearDiscriminantAnalysis().fit(features(Ctr, W), ytr)
    return lda.predict(features(Cte, W))


def within(C, y, seed=0):
    pred = np.empty_like(y)
    for tr, te in StratifiedKFold(5, shuffle=True, random_state=seed).split(C, y):
        pred[te] = fit_predict(C[tr], y[tr], C[te])
    return (pred == y).mean()


def pattern(C, y):
    W = csp(C, y)
    A = np.linalg.pinv(W).T
    return A[:, 0], A[:, 1]


def main():
    files = sorted((ROOT / "data" / "epochs").glob("S*.npz"))
    subs = [np.load(f) for f in files]
    ids = [int(f.stem[1:]) for f in files]
    C = [s["C"].astype(np.float64) for s in subs]
    Y = [s["y"] for s in subs]
    names = subs[0]["ch"].tolist()
    info = mne.create_info(names, 160, "eeg")
    info.set_montage("standard_1005")
    xy = (_find_topomap_coords(info, picks=list(range(len(names)))) - [0, 0.019]) / 0.095
    rng = np.random.default_rng(0)
    out = []
    for i, sid in enumerate(ids):
        Cs, ys = C[i], Y[i]
        others = [j for j in range(len(ids)) if j != i]
        sums = [sum(C[j][Y[j] == c].sum(0) for j in others) for c in (0, 1)]
        counts = [sum(int((Y[j] == c).sum()) for j in others) for c in (0, 1)]

        def pooled(cal):
            a = (sums[0] + Cs[cal][ys[cal] == 0].sum(0)) / (counts[0] + (ys[cal] == 0).sum())
            b = (sums[1] + Cs[cal][ys[cal] == 1].sum(0)) / (counts[1] + (ys[cal] == 1).sum())
            W = csp_from_means(a, b)
            F = np.concatenate([features(C[j], W) for j in others] + [features(Cs[cal], W)])
            yy = np.concatenate([Y[j] for j in others] + [ys[cal]])
            return W, LinearDiscriminantAnalysis().fit(F, yy)

        W, lda = pooled(np.array([], dtype=int))
        cross = (lda.predict(features(Cs, W)) == ys).mean()
        w = np.mean([within(Cs, ys, seed) for seed in range(5)])
        w_short = np.mean([within(subs[i]["C_short"].astype(np.float64), ys, seed) for seed in range(5)])
        curve_mix = {k: [] for k in CALIB}
        curve_own = {k: [] for k in CALIB if k >= 10}
        for _ in range(REPEATS):
            idx = rng.permutation(len(ys))
            te, pool = idx[:TEST], idx[TEST:]
            for k in CALIB:
                cal = pool[:k]
                W, lda = pooled(cal)
                curve_mix[k].append((lda.predict(features(Cs[te], W)) == ys[te]).mean())
                if k in curve_own and len(set(ys[cal])) == 2:
                    curve_own[k].append((fit_predict(Cs[cal], ys[cal], Cs[te]) == ys[te]).mean())
        p1, p2 = pattern(Cs, ys)
        erd = subs[i]["erd"]
        out.append({
            "id": sid,
            "n": int(len(ys)),
            "within": round(float(w), 4),
            "within_short": round(float(w_short), 4),
            "cross": round(float(cross), 4),
            "mix": {k: round(float(np.mean(v)), 4) for k, v in curve_mix.items()},
            "own": {k: round(float(np.mean(v)), 4) for k, v in curve_own.items() if v},
            "erd": {
                "left": [round(float(x), 3) for x in erd[ys == 0].mean(0)],
                "right": [round(float(x), 3) for x in erd[ys == 1].mean(0)],
            },
            "pattern": [[round(float(x), 4) for x in p1 / np.abs(p1).max()], [round(float(x), 4) for x in p2 / np.abs(p2).max()]],
        })
        print(sid, round(w, 3), round(cross, 3), flush=True)

    n = int(np.median([o["n"] for o in out]))
    threshold = int(binom.ppf(0.95, n, 0.5) + 1) / n
    within_acc = np.array([o["within"] for o in out])
    cross_acc = np.array([o["cross"] for o in out])
    summary = {
        "volunteers": len(out),
        "trials_median": n,
        "chance_threshold": round(threshold, 4),
        "within_mean": round(float(within_acc.mean()), 4),
        "cross_mean": round(float(cross_acc.mean()), 4),
        "within_short_window_mean": round(float(np.mean([o["within_short"] for o in out])), 4),
        "within_median": round(float(np.median(within_acc)), 4),
        "cross_median": round(float(np.median(cross_acc)), 4),
        "wilcoxon_p_within_vs_cross": float(wilcoxon(within_acc, cross_acc).pvalue),
        "within_above_threshold": int((within_acc >= threshold).sum()),
        "cross_above_threshold": int((cross_acc >= threshold).sum()),
        "cross_beats_within": int((cross_acc > within_acc).sum()),
        "mix_mean": {k: round(float(np.mean([o["mix"][k] for o in out])), 4) for k in CALIB},
        "own_mean": {k: round(float(np.mean([o["own"][k] for o in out if k in o["own"]])), 4) for k in CALIB if k >= 10},
        "erd_contrast": {
            "C3_right_minus_left": round(float(np.mean([o["erd"]["right"][0] - o["erd"]["left"][0] for o in out])), 3),
            "C4_left_minus_right": round(float(np.mean([o["erd"]["left"][1] - o["erd"]["right"][1] for o in out])), 3),
        },
    }
    data = {"summary": summary, "channels": names, "xy": xy.round(4).tolist(), "volunteers": out}
    (ROOT / "docs" / "data.json").write_text(json.dumps(data))
    print(json.dumps(summary, indent=1))


if __name__ == "__main__":
    main()
