"""Offline Japanese speech from the multilingual model's built-in voice."""
import argparse
from pathlib import Path
import os
import random
import numpy as np
import torch
import soundfile as sf
from chatterbox.mtl_tts import ChatterboxMultilingualTTS

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("script", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--lang", default="ja")
    parser.add_argument("--seed", type=int, default=47)
    parser.add_argument("--lines", action="store_true")
    args = parser.parse_args()
    script = args.script.read_text(encoding="utf8").strip()
    parts = [s.strip() for s in script.splitlines() if s.strip()] if args.lines else [script]
    if not script or any(len(s)>240 for s in parts):
        parser.error("1行に1文ずつ、240文字以内で書いてください。")
    model_dir = Path(__file__).resolve().parents[1]/".studio/models/chatterbox"
    device = os.getenv("NAMAKE_DEVICE", "mps" if torch.backends.mps.is_available() else "cpu")
    print(device, flush=True)
    model = ChatterboxMultilingualTTS.from_local(model_dir, device=device)
    for index, text in enumerate(parts):
        out = args.output
        if args.lines:
            out = out.with_name(f"{out.stem}-{index+1}.wav")
        if out.exists():
            raise FileExistsError(out)
        random.seed(args.seed+index)
        torch.manual_seed(args.seed+index)
        np.random.seed(args.seed+index)
        wav = model.generate(text, language_id=args.lang, temperature=.65, cfg_weight=.4)
        x = wav.detach().cpu().numpy().reshape(-1)
        if not np.isfinite(x).all() or np.max(np.abs(x))<.001:
            raise ValueError("音声データを確認してください。")
        with out.open("xb") as f:
            sf.write(f, x, model.sr, format="WAV")
        print(out, len(x)/model.sr, flush=True)

if __name__ == "__main__":
    main()
