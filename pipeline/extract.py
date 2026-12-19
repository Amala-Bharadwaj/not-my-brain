"""Download PhysioNet EEGMMIDB imagery runs and save filtered epochs per volunteer."""
import shutil
import urllib.request
from pathlib import Path

import mne
import numpy as np

mne.set_log_level("ERROR")
BASE = "https://physionet.org/files/eegmmidb/1.0.0"
RUNS = [4, 8, 12]
ROOT = Path(__file__).resolve().parents[1]
TMP = ROOT / "data" / "raw"
OUT = ROOT / "data" / "epochs"


def load(subject):
    raws = []
    for run in RUNS:
        name = f"S{subject:03d}R{run:02d}.edf"
        path = TMP / name
        if not path.exists():
            urllib.request.urlretrieve(f"{BASE}/S{subject:03d}/{name}", path)
        raws.append(mne.io.read_raw_edf(path, preload=True))
    raw = mne.concatenate_raws(raws)
    mne.datasets.eegbci.standardize(raw)
    raw.set_montage("standard_1005")
    return raw


def covs(X):
    X = X - X.mean(-1, keepdims=True)
    C = np.einsum("nct,ndt->ncd", X, X) / X.shape[-1]
    return (C / np.trace(C, axis1=1, axis2=2)[:, None, None]).astype(np.float32)


def extract(subject):
    raw = load(subject)
    if raw.info["sfreq"] != 160:
        return None
    events, _ = mne.events_from_annotations(raw, event_id=dict(T1=0, T2=1))
    mu = raw.copy().filter(8.0, 13.0, fir_design="firwin", skip_by_annotation="edge")
    mu_ep = mne.Epochs(mu, events, tmin=-1.0, tmax=3.0, baseline=None, picks=["C3", "C4"], preload=True)
    power = mu_ep.get_data() ** 2
    t = mu_ep.times
    base = power[:, :, (t >= -1.0) & (t < 0.0)].mean(-1)
    task = power[:, :, (t >= 0.5) & (t < 2.5)].mean(-1)
    raw.filter(7.0, 30.0, fir_design="firwin", skip_by_annotation="edge")
    ep = mne.Epochs(raw, events, tmin=0.5, tmax=2.5, baseline=None, picks="eeg", preload=True)
    X = ep.get_data()
    return dict(
        C=covs(X),
        C_short=covs(X[:, :, (ep.times >= 1.0) & (ep.times <= 2.0)]),
        y=ep.events[:, -1],
        erd=(10 * np.log10(task / base)).astype(np.float32),
        ch=np.array(ep.ch_names),
        pos=np.array([ep.info["chs"][i]["loc"][:3] for i in range(len(ep.ch_names))]),
    )


def main():
    TMP.mkdir(parents=True, exist_ok=True)
    OUT.mkdir(parents=True, exist_ok=True)
    for s in range(1, 110):
        out = OUT / f"S{s:03d}.npz"
        if out.exists():
            continue
        d = extract(s)
        if d is None:
            print(s, "skipped: sampling rate")
        else:
            np.savez_compressed(out, **d)
            print(s, d["C"].shape, flush=True)
        for f in TMP.glob(f"S{s:03d}*"):
            f.unlink()


if __name__ == "__main__":
    main()
