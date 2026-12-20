Taruh folder adapter hasil fine-tuning di sini, sehingga strukturnya:

    adapters/
      adapter_gemma4_dior/
        adapter_config.json
        adapter_model.safetensors

Folder ini di-mount ke container vLLM sebagai /adapters (read-only).
