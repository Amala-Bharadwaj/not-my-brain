# Not My Brain

Live site: https://amala-bharadwaj.github.io/not-my-brain/

A brain-computer interface can read an imagined hand movement from EEG, but it usually has to be trained on the person who will use it. Not My Brain asks how much that matters. It takes 106 real volunteers from the PhysioNet EEG Motor Movement/Imagery Dataset and, for each person, compares an interface trained on their own recordings with one trained only on the other 105 people. The web app lets you pick any volunteer, see the scalp map the classifier relies on, see how their mu rhythm changed when they imagined each fist, and see where they sit among everyone else.

## What it found

All numbers below come from `pipeline/analyze.py` run on the public data and are stored in `docs/data.json`.

With about 45 trials per person, an accuracy of 64.4 percent is needed to beat a coin flip at p < 0.05 (one-sided binomial test). On average the two interfaces scored about the same: 60.3 percent when trained on the person's own trials and 61.5 percent when trained on the other 105 people (Wilcoxon signed-rank p = 0.14). The average hides large differences between people:

- 25 volunteers were read above chance by both interfaces.
- 13 were read above chance only by the interface trained on other people.
- 7 were read above chance only by their own personal interface. Volunteer 53 is the clearest case: 90 percent trained on themselves, 44 percent trained on everyone else.
- 61 of 106 were not read above chance by either one with this method and this amount of data.

Adding up to 30 of a person's own trials to the roughly 4,700 trials from everyone else barely moved the shared interface (61.2 percent with none, 60.9 percent with 30). Their own trials are a tiny fraction of the training set. Trained on those 30 trials alone, the personal interface averaged 57.3 percent on the same held-out trials.

The textbook neuroscience is that imagining a hand movement quiets the 8 to 13 Hz mu rhythm over the motor cortex on the opposite side of the head (electrode C4 for the left hand, C3 for the right). Averaged over everyone, the data shows this: mu power at C3 dropped 0.16 dB more for the right fist than the left, and at C4 0.21 dB more for the left fist than the right. Only 18 of the 106 volunteers showed the full crossover on both sides.

## How it works

1. `pipeline/extract.py` downloads runs 4, 8 and 12 for each volunteer from PhysioNet (imagine opening and closing the left or right fist), filters 7 to 30 Hz, cuts 0.5 to 2.5 seconds after each cue, and saves one trace-normalized 64 by 64 covariance matrix per trial. It also saves the 8 to 13 Hz power change at C3 and C4 relative to the second before the cue. Volunteers 88, 92 and 100 were recorded at 128 Hz instead of 160 Hz and are skipped.
2. `pipeline/analyze.py` classifies left versus right with common spatial patterns (4 filters) and linear discriminant analysis. Each person is scored three ways: 5-fold cross-validation on their own trials (repeated with 5 shuffles), training on all other volunteers and testing on all of their trials, and training on everyone else plus 4 to 30 of their own trials and testing on 14 held-out trials (10 random splits).
3. `docs/` is a static page that reads `docs/data.json` and draws everything in the browser.

The method follows standard practice: the 7 to 30 Hz band and CSP with LDA as in the MNE-Python motor imagery example and Blankertz et al. (2008), the 0.5 to 2.5 second post-cue window that many motor imagery studies use as a fixed window, and the chance threshold from Combrisson and Jerbi (2015). The shorter 1 to 2 second window used in the MNE example gave a lower within-person mean of 55.4 percent, which is also reported in `data.json`.

To rerun it:

```
pip install -r requirements.txt
cd pipeline
python extract.py
python analyze.py
```

The download is about 850 MB and is deleted volunteer by volunteer after extraction. The analysis takes a few minutes on a laptop CPU.

## Limitations

This uses one classic method and about 45 trials per person, so many volunteers sit near chance. Newer methods (filter banks, Riemannian geometry, deep networks) and longer recordings would raise the numbers, and the share of people who cannot be decoded would likely shrink. The calibration experiment simply pools trials; methods that weight the new person's trials more heavily would probably do better. It is a research and teaching tool, not a medical device, and it says nothing about any individual's health.

## Credits

Data: Schalk, G., McFarland, D.J., Hinterberger, T., Birbaumer, N., Wolpaw, J.R. BCI2000: A General-Purpose Brain-Computer Interface (BCI) System. IEEE Transactions on Biomedical Engineering 51(6):1034-1043, 2004. Distributed by PhysioNet (Goldberger et al., Circulation 101(23):e215-e220, 2000) under the Open Data Commons Attribution License v1.0.

References: Blankertz, B., Tomioka, R., Lemm, S., Kawanabe, M., Muller, K.-R. Optimizing Spatial Filters for Robust EEG Single-Trial Analysis. IEEE Signal Processing Magazine 25(1):41-56, 2008. Combrisson, E., Jerbi, K. Exceeding chance level by chance. Journal of Neuroscience Methods 250:126-136, 2015. Pfurtscheller, G., Lopes da Silva, F.H. Event-related EEG/MEG synchronization and desynchronization. Clinical Neurophysiology 110(11):1842-1857, 1999.

Libraries: MNE-Python, NumPy, SciPy and scikit-learn. Fonts: Instrument Serif, Inter and JetBrains Mono from Google Fonts.
