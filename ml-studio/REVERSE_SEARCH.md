# Wave 3 reverse dictionary

Microsoft's baseline code is MIT-licensed. Preserve the copyright and permission notice on redistribution and review the upstream OpenHands architecture notices before copying it. The official testing script expects extracted pose sequences and a dataset-derived gloss dictionary. [Repository license](https://github.com/microsoft/ASL-citizen-code/blob/main/LICENSE) · [ST-GCN evaluation](https://github.com/microsoft/ASL-citizen-code/tree/main/ST-GCN)

The Microsoft Research dataset terms restrict ASL Citizen videos and derivatives to non-commercial research consistent with participant consent, prohibit redistribution and standalone hosting, and require deletion of identifiable data and backups when research ends. The release at tag `checkpoints_v1`, commit `65a3c62`, supplies `ASL_citizen_stgcn_weights.zip` without a separate public inference grant on the release page. Keep the weights out of distribution and production images pending written clearance. Research access to the dataset also requires compliance with its terms. [Dataset license](https://www.microsoft.com/en-us/research/project/asl-citizen/dataset-license/) · [Checkpoint release](https://github.com/microsoft/ASL-citizen-code/releases/tag/checkpoints_v1)

The private Pilot service uses the independently trained PopSign ONNX baseline. Its weights and synthetic parity fixtures can be distributed with the attribution in the practice bundle README. Public learner release is pending field validation. Retrieval uses the registered model version `asl-practice-popsign-1`, schema `holistic-543`, unmirrored xyz triples in pose, face, left-hand, right-hand order, zeros for missing points. Frames with a visible wrist at fewer than two sampled time steps yield no candidates. Candidate indices map to the registered model label table. The ten-label benchmark is a closed vocabulary test.

From the root with Python 3.11 and `ml-studio/requirements-popsign.txt` installed:

```sh
python ml-studio/evaluate_reverse.py
python ml-studio/evaluate_reverse.py --webcam /private/manifest.json --output /private/webcam-report.json
python ml-studio/finetune_practice.py /private/new-pilot.json /private/candidate-v2
```

The first command uses the two fixed Public test signers from PopSign v5 and writes aggregate recall, miss counts and a checksummed synthetic golden ranking under `artifacts/reverse-popsign-1`. The webcam command accepts a private JSON array with `signer_group`, `label` and a relative `path` to each Holistic Parquet. Use pseudonymous signer groups, document consent locally, and exclude training and tuning signers. Weak positive clips count as misses. The webcam beta target is 75%.

Practice fine-tuning accepts the same manifest with `split` set to train, tune or test. Collect new signers with coverage of dog/book, the other eight labels and out-of-catalogue clips labeled unknown in every split. Store private inputs and candidate output outside version control. The command initializes from the existing weights, tunes on separate signers and reports per-label F1 and negative false accepts on held-out signers. Review macro-F1 ≥0.85, false accepts ≤5%, and rerun runtime parity before a new release.

## Reproduce the internal ASL Citizen comparison

Use a separate Python 3.11 environment with `ml-studio/requirements-citizen.txt`. Check out Microsoft's repository at `17f0148b00ef87a5957ec103da8d10bd8eb1fa23` and obtain `ASL_citizen_stgcn_weights.zip` from the linked release in a private scratch directory. Run `python ml-studio/evaluate_citizen.py PATH_TO_CHECKOUT PATH_TO_WEIGHTS_ZIP`. The evaluator reads the official split indexes and 30 test videos by HTTP range. It deletes each temporary clip after extraction and writes only aggregate metrics to `artifacts/reverse-popsign-1/citizen-test.json`.

The sample is stratified across the ten Pilot gloss families, with three clips selected by filename hash per family before inference. The ST-GCN score uses the exact numbered gloss among all official classes. The service baseline uses a ten-family vocabulary. Interpret each score against its own retrieval task. The source recordings exercise real signers on the ASL Citizen collection platform. Pilot webcam field validation requires separate captures from the target users. [Collection and evaluation protocol](https://arxiv.org/html/2304.05934v2)

On the 30 sampled videos from 10 signers, ST-GCN retrieved 25/30 exact glosses (83.33%, 2,731 classes). The service baseline retrieved 26/30 families (86.67%, 10 classes), including 0/3 for fish. On the separate PopSign test partition the baseline retrieved 311/332 (93.67%), with seven insufficient-signal misses. [ASL Citizen results](artifacts/reverse-popsign-1/citizen-test.json) · [PopSign results](artifacts/reverse-popsign-1/benchmark.json)
