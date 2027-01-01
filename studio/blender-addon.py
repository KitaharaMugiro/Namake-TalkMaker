"""Load the pinned bridge only for this Blender process."""
import bpy
import importlib.util
import os
import sys
from pathlib import Path

base = Path(__file__).resolve().parents[1] / ".studio"
addon = next((base / "py/lib").glob("python*/site-packages/blender_mcp/bundled/addon.py"))
spec = importlib.util.spec_from_file_location("namake_blender_bridge", addon)
bridge = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = bridge
spec.loader.exec_module(bridge)
bridge.register()
if os.environ.get("NAMAKE_BLENDER_SMOKE") == "1":
    def finish():
        bridge.unregister()
        bpy.ops.wm.quit_blender()
    bpy.app.timers.register(finish, first_interval=28)
