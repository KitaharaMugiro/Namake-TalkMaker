# Quadrant — 2本の軸の中での位置

世の中のやり方を2本の軸に並べ、自分がどこにいるかを見せる。

- 用意するもの：軸の両端の言葉（`x`：左・右、`y`：上・下）、項目（`label`、必要なら `sub`、位置 `x`・`y` は -1〜1）。自分の項目に `me: true`。
- `paper` のカード（`radius-lg`）1枚が平面。軸は `prop-shade` の `stroke-feature`、両端の言葉は `caption` ＋ `ink-muted`。
- 項目は `key` の点と `label`、補足は `caption` ＋ `ink-muted`。
- 自分の象限だけ `key` のタイル（`radius-md`）にし、その中央に `headline` の `on-key` で言葉を置く。タイルは最後に跳ねて出る。
- 項目は5つまで。同じ象限に3つ以上置かない。ラベルが軸に重なるときは位置を軸から離す。
