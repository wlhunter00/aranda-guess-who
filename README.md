# aranda-guess-who
Online 1v1 Guess Who with the Aranda family cards

## Card assets

- `cards/<batch>/<name>.jpg`: one 360x460 portrait per card, for the grey, red, yellow and blue batches (24 each) and the two wild cards (Will, Lenox).
- `cards/cards.json`: id, display name and image path of every card, per batch, in printed order.
- `source/`: the original card-sheet PDFs.
- `scripts/extract_cards.py`: regenerates `cards/` from the PDFs.
