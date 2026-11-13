# The guide character's files

The on-screen guide is a realistic 3D person. Its model and animations come from **Mixamo** (free, needs an Adobe
login), so they're downloaded by hand and put in this folder. They are **not** committed to git: Mixamo's terms let
the files ship inside an app but not be handed out as raw files. `npm run package` bundles them into the app.

Without `character.fbx` the guide still works: the arrow and a bubble, no person.

## Download (mixamo.com)

1. **Characters** tab → search **Remy** → select it (any realistic one works; keep the same one for every file).
2. Then, with that character still selected, for each row below: **Animations** tab → search the name → click the
   first match → set the options → **Download**. Save with exactly the file name given, into this folder.

| Save as | Animation (search) | Download options |
| --- | --- | --- |
| `character.fbx` | **Breathing Idle** | FBX Binary, **With Skin**, 30 fps, no keyframe reduction |
| `idle.fbx` | Breathing Idle | FBX Binary, **Without Skin**, 30 fps |
| `shift.fbx` | Weight Shift | FBX Binary, Without Skin, 30 fps |
| `walk.fbx` | Walking (tick **In Place**) | FBX Binary, Without Skin, 30 fps |
| `jump.fbx` | Jump | FBX Binary, Without Skin, 30 fps |
| `wave.fbx` | Waving | FBX Binary, Without Skin, 30 fps |
| `celebrate.fbx` | Cheering | FBX Binary, Without Skin, 30 fps |
| `think.fbx` | Thinking | FBX Binary, Without Skin, 30 fps |

No pointing animation is needed: the code aims the arm, head and eyes at the exact target itself. Any file that's
missing falls back to the idle (a hop without `jump.fbx` is drawn in code).

To try other files without copying them here: `GAIDE_GUIDE_DIR=/path/to/folder npm run dev` (a `character.glb` with
clips named idle / walk / … also works).
