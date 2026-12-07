"""Render the input and output signatures from the exported artifacts."""

from pathlib import Path

import numpy as np
import onnxruntime as ort
from ai_edge_litert.interpreter import Interpreter


def onnx_session(path: Path) -> ort.InferenceSession:
    options = ort.SessionOptions()
    options.intra_op_num_threads = 1
    options.inter_op_num_threads = 1
    return ort.InferenceSession(str(path), options, providers=["CPUExecutionProvider"])


def lite_interpreter(path: Path) -> Interpreter:
    interpreter = Interpreter(model_path=str(path), num_threads=1)
    interpreter.allocate_tensors()
    return interpreter


def onnx_signature(session: ort.InferenceSession) -> dict:
    def tensor(node) -> dict:
        dtype = "float32" if node.type == "tensor(float)" else node.type
        return {"name": node.name, "shape": node.shape, "dtype": dtype}

    return {"inputs": list(map(tensor, session.get_inputs())), "outputs": list(map(tensor, session.get_outputs()))}


def lite_signature(interpreter: Interpreter) -> dict:
    def tensor(details) -> dict:
        return {"name": details["name"], "shape": details["shape_signature"].tolist(),
                "dtype": np.dtype(details["dtype"]).name}

    return {"inputs": list(map(tensor, interpreter.get_input_details())),
            "outputs": list(map(tensor, interpreter.get_output_details()))}


def lite_predict(interpreter: Interpreter, batch: np.ndarray) -> np.ndarray:
    input_details, = interpreter.get_input_details()
    output_details, = interpreter.get_output_details()
    interpreter.set_tensor(input_details["index"], batch)
    interpreter.invoke()
    return interpreter.get_tensor(output_details["index"])[0]
