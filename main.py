import os
import shutil
import tempfile
from fastapi import FastAPI, HTTPException, BackgroundTasks, UploadFile, File, Header
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pydantic import BaseModel, HttpUrl
from typing import List, Optional, Dict, Any
import database
import ingest

app = FastAPI(title="Ingestagram AI Server", description="Personal Instagram Reel Knowledge Ingestion Server")

# In-memory lock or simple set to prevent concurrent double-processing of same URL
processing_urls = set()

# Initialize DB on startup
@app.on_event("startup")
def startup_event():
    database.init_db()
    # Create static dir if not exists
    os.makedirs("static", exist_ok=True)

class IngestRequest(BaseModel):
    url: str
    browser: Optional[str] = None

@app.post("/api/ingest")
async def api_ingest(request: IngestRequest, x_gemini_api_key: Optional[str] = Header(None)):
    """Processes an Instagram Reel URL to extract structured notes."""
    url = str(request.url).strip()
    if not url:
        raise HTTPException(status_code=400, detail="URL cannot be empty")
        
    if url in processing_urls:
        raise HTTPException(status_code=429, detail="This URL is already being processed. Please wait.")
        
    processing_urls.add(url)
    try:
        note = await ingest.process_reel_url(url, cookies_browser=request.browser, api_key=x_gemini_api_key)
        return {"success": True, "note": note}
    except Exception as e:
        print(f"Error ingesting Reel {url}: {e}")
        return {"success": False, "error": str(e)}
    finally:
        processing_urls.discard(url)

@app.post("/api/upload")
async def api_upload(file: UploadFile = File(...), x_gemini_api_key: Optional[str] = Header(None)):
    """Handles direct upload of a Reel video file (.mp4) and extracts notes."""
    if not file.filename.lower().endswith(('.mp4', '.mov', '.avi', '.mkv', '.webm', '.m4v')):
        raise HTTPException(status_code=400, detail="Only video files are supported (.mp4, .mov, etc.)")
        
    # Save the uploaded file to a temporary location
    try:
        fd, temp_path = tempfile.mkstemp(suffix=os.path.splitext(file.filename)[1])
        with os.fdopen(fd, 'wb') as tmp:
            shutil.copyfileobj(file.file, tmp)
            
        print(f"Saved uploaded file to temp path: {temp_path}")
        
        # Process the file
        note = await ingest.process_uploaded_file(temp_path, file.filename, api_key=x_gemini_api_key)
        return {"success": True, "note": note}
    except Exception as e:
        print(f"Error processing uploaded video {file.filename}: {e}")
        # Clean up temp file on failure
        if 'temp_path' in locals() and os.path.exists(temp_path):
            try:
                os.remove(temp_path)
            except:
                pass
        return {"success": False, "error": str(e)}


@app.get("/api/notes")
def api_get_notes(
    search: Optional[str] = None,
    category: Optional[str] = None,
    tag: Optional[str] = None
):
    """Lists notes with optional search and filters."""
    try:
        notes = database.get_notes(search_query=search, category=category, tag=tag)
        return notes
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/notes/{note_id}")
def api_get_note_detail(note_id: int):
    """Gets details for a single note."""
    note = database.get_note(note_id)
    if not note:
        raise HTTPException(status_code=404, detail="Note not found")
    return note

@app.delete("/api/notes/{note_id}")
def api_delete_note(note_id: int):
    """Deletes a note."""
    success = database.delete_note(note_id)
    if not success:
        raise HTTPException(status_code=404, detail="Note not found")
    return {"success": True}

@app.get("/api/categories")
def api_get_categories():
    """Gets all distinct categories for filtering."""
    try:
        categories = database.get_all_categories()
        return categories
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/tags")
def api_get_tags():
    """Gets all distinct tags for filtering."""
    try:
        tags = database.get_all_tags()
        return tags
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# Mount static files. Serves UI from 'static' directory.
# We mount static at root but serve index.html at root explicitly, to let FastAPI resolve other paths correctly
@app.get("/")
def get_index():
    return FileResponse("static/index.html")

app.mount("/", StaticFiles(directory="static", html=True), name="static")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
