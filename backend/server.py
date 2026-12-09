import os
import uvicorn


if __name__ == "__main__":
    catalyst_port = os.getenv("X_ZOHO_CATALYST_LISTEN_PORT") or os.getenv("PORT")
    is_deployed = bool(catalyst_port)
    port = int(catalyst_port or 8080)
    host = os.getenv("HOST", "0.0.0.0" if is_deployed else "127.0.0.1")
    uvicorn.run("app.main:app", host=host, port=port, reload=not is_deployed)