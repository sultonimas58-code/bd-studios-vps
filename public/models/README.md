# Real-ESRGAN general x4v3 model

`realesr-general-x4v3.onnx` is a clean ONNX export of the official Real-ESRGAN `realesr-general-x4v3` weights. The model is loaded from this same-origin path only when `enhanceImageData()` is called.

The ONNX export was published by CoderViking at Hugging Face commit `c6a971706797c7502945a2b4c4274fce4900d4ab`. Its model card documents opset 17, dynamic image dimensions, RGB NCHW float32 input normalized to `[0, 1]`, and output at 4× resolution. The documented graph operations are standard ONNX operations supported by ONNX Runtime Web WASM.

- Model card and reproducible export: https://huggingface.co/CoderViking/realesr-general-x4v3-onnx/tree/c6a971706797c7502945a2b4c4274fce4900d4ab
- Original project and weights: https://github.com/xinntao/Real-ESRGAN/tree/v0.2.5.0
- Model file SHA-256: `1940a93ee08283a0a7286183186357b1688fe9fa8ede74604b424586aaddf112`
- Source weights SHA-256: `8dc7edb9ac80ccdc30c3a5dca6616509367f05fbc184ad95b731f05bece96292`
- License: BSD 3-Clause; see [REAL-ESRGAN-LICENSE.txt](./REAL-ESRGAN-LICENSE.txt).

The adapter uses 128-pixel core tiles with 16-pixel context. Output defaults to the input dimensions; optional 2× or 4× output is available for small frames. The model processes one frame at a time and is not a temporal video-restoration model.
