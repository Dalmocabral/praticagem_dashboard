import os
import json
import time
import asyncio
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.responses import JSONResponse, FileResponse
from fastapi.staticfiles import StaticFiles

from scraper.scraper import scrape_data

# Armazenamento em memória dos dados raspados
cached_data = None
last_scrape_monotonic = 0.0
SCRAPE_INTERVAL_SECONDS = 300  # Intervalo de 5 minutos
scrape_lock = asyncio.Lock()

async def ensure_fresh_data(force: bool = False):
    """Garante que os dados em memória estejam atualizados (evita servir dados antigos)."""
    global cached_data, last_scrape_monotonic

    now = time.monotonic()
    is_stale = (cached_data is None) or ((now - last_scrape_monotonic) >= SCRAPE_INTERVAL_SECONDS)

    if not force and not is_stale:
        return cached_data

    async with scrape_lock:
        # Verifica novamente após adquirir o lock (evita raspagens duplicadas simultâneas)
        now = time.monotonic()
        is_stale = (cached_data is None) or ((now - last_scrape_monotonic) >= SCRAPE_INTERVAL_SECONDS)
        if not force and not is_stale:
            return cached_data

        print("[SCRAPER] Executando coleta em tempo real da Praticagem...")
        loop = asyncio.get_running_loop()
        data = await loop.run_in_executor(None, scrape_data)
        if data and data.get("navios") is not None:
            cached_data = data
            last_scrape_monotonic = time.monotonic()
            print(f"[SCRAPER] Coleta concluída com sucesso. Última atualização: {data.get('ultima_atualizacao')}")

            if os.path.exists("dist"):
                try:
                    with open("dist/data.json", "w", encoding="utf-8") as f:
                        json.dump(cached_data, f, ensure_ascii=False, indent=2)
                except Exception as e:
                    print(f"[SCRAPER] Aviso ao salvar em dist/data.json: {e}")

    return cached_data

async def scraper_background_loop():
    """Loop assíncrono em segundo plano para manter os dados atualizados a cada 5 minutos."""
    while True:
        try:
            await ensure_fresh_data(force=False)
        except Exception as e:
            print(f"[SCRAPER] Erro no ciclo de scraping: {e}")

        await asyncio.sleep(60)

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Inicia o loop em segundo plano imediatamente sem bloquear a abertura da porta no Render
    task = asyncio.create_task(scraper_background_loop())
    yield
    task.cancel()

app = FastAPI(title="Praticagem Dashboard", lifespan=lifespan)

# Endpoint de verificação e ping (UptimeRobot pinga aqui para manter o Render acordado)
@app.get("/healthz")
@app.get("/ping")
async def healthz():
    last_update = cached_data.get("ultima_atualizacao") if cached_data else "Coletando dados iniciais..."
    total_navios = len(cached_data.get("navios", [])) if cached_data else 0
    return {
        "status": "ok",
        "service": "praticagem-dashboard",
        "ultima_atualizacao": last_update,
        "total_navios": total_navios
    }

# Endpoint data.json consumido pelo frontend React
@app.get("/data.json")
async def get_data():
    try:
        data = await ensure_fresh_data(force=False)
    except Exception as e:
        print(f"[API] Erro ao obter dados atualizados: {e}")
        data = cached_data

    if data is not None and data.get("navios") is not None:
        return JSONResponse(
            content=data,
            headers={
                "Cache-Control": "no-cache, no-store, must-revalidate",
                "Pragma": "no-cache",
                "Expires": "0"
            }
        )

    return JSONResponse(
        status_code=503,
        content={"error": "Dados em processo de coleta. Tente novamente em alguns segundos."}
    )

# Endpoint manual para forçar raspagem se necessário
@app.post("/api/scrape")
async def trigger_scrape():
    data = await ensure_fresh_data(force=True)
    return {"status": "success", "ultima_atualizacao": data.get("ultima_atualizacao") if data else None}

# Servir arquivos do frontend React (pasta dist/)
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DIST_DIR = os.path.join(BASE_DIR, "dist")

if os.path.exists(DIST_DIR):
    assets_dir = os.path.join(DIST_DIR, "assets")
    if os.path.exists(assets_dir):
        app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

    @app.get("/{full_path:path}")
    async def serve_frontend(full_path: str):
        no_cache_headers = {
            "Cache-Control": "no-cache, no-store, must-revalidate",
            "Pragma": "no-cache",
            "Expires": "0",
        }
        # Se for um arquivo estático específico da raiz (como pwa-icon.svg, sw.js, etc.)
        target_file = os.path.join(DIST_DIR, full_path)
        if full_path and os.path.isfile(target_file):
            if full_path in {"index.html", "sw.js", "registerSW.js", "manifest.webmanifest"}:
                return FileResponse(target_file, headers=no_cache_headers)
            return FileResponse(target_file)
        
        # Qualquer outra rota entrega o index.html sem cache (SPA Fallback)
        return FileResponse(os.path.join(DIST_DIR, "index.html"), headers=no_cache_headers)
else:
    @app.get("/")
    async def index():
        return {
            "message": "Servidor online. O frontend ainda não foi compilado. Execute 'npm run build'."
        }

if __name__ == "__main__":
    import uvicorn
    port = int(os.environ.get("PORT", 8000))
    print(f"Iniciando servidor na porta {port}...")
    uvicorn.run("server:app", host="0.0.0.0", port=port, reload=True)
