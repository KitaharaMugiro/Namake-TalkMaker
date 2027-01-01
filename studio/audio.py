"""Use only a preinstalled local MusicGen checkpoint."""
from pathlib import Path
import sys
import torch
import soundfile as sf
from audiocraft.models import MusicGen
folder=Path(__file__).resolve().parents[1]/".studio/models/musicgen-small"
out=Path(sys.argv[2])
if not all((folder/name).is_file() for name in ("state_dict.bin","compression_state_dict.bin")):
    raise FileNotFoundError(folder)
if out.exists():
    raise FileExistsError(out)
model=MusicGen.get_pretrained(str(folder),device="cpu")
model.set_generation_params(duration=8)
with torch.no_grad():
    waveform=model.generate([sys.argv[1]])[0].cpu().numpy().T
with out.open("xb") as f:
    sf.write(f,waveform,model.sample_rate,format="WAV")
