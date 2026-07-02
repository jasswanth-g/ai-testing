import os
import time
import tempfile
import asyncio
from concurrent.futures import ThreadPoolExecutor
from typing import Dict, Any, List, Optional
import yt_dlp
from google import genai
from pydantic import BaseModel, Field

# Define schema for the structured note
class ReelNote(BaseModel):
    category: str = Field(description="A single category that best represents the content (e.g., Technology, Productivity, Cooking, Finance, Health & Fitness, Business, Travel, Life Hack, Education).")
    tags: List[str] = Field(description="A list of 2-5 lowercase search tags or keywords related to the content.")
    summary: str = Field(description="An executive summary of the content in 1-2 sentences.")
    key_points: List[str] = Field(description="A list of key takeaways, insights, or steps explained in the video.")
    action_items: List[str] = Field(description="A list of actionable steps or practical tips for the user (can be empty if none).")
    code_or_recipe: str = Field(description="Any code snippets, formulas, or step-by-step recipes mentioned in the video (using markdown formatting, can be empty if none).")
    full_structured_note: str = Field(description="A comprehensive, beautifully formatted markdown note summarizing the video in detail. Use headings, bullet points, bold text, lists, and code blocks as appropriate. Do not include a title header inside this markdown block.")

# Download helper using thread pool for async execution of synchronous yt-dlp
def _download_video_sync(url: str, download_dir: str, cookies_browser: Optional[str] = None) -> Dict[str, Any]:
    # We use best mp4 video or best combined format
    ydl_opts = {
        'outtmpl': os.path.join(download_dir, '%(id)s.%(ext)s'),
        'format': 'bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best',
        'quiet': True,
        'no_warnings': True,
        'http_headers': {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        }
    }
    
    if cookies_browser == 'cookies.txt' or (cookies_browser == 'none' and os.path.exists("cookies.txt")) or (not cookies_browser and os.path.exists("cookies.txt")):
        if os.path.exists("cookies.txt"):
            ydl_opts['cookiefile'] = "cookies.txt"
            print("Using cookies.txt file for authentication.")
    elif cookies_browser and cookies_browser.lower() != 'none':
        ydl_opts['cookiesfrombrowser'] = (cookies_browser.lower(),)
    
    with yt_dlp.YoutubeDL(ydl_opts) as ydl:
        info = ydl.extract_info(url, download=True)
        filename = ydl.prepare_filename(info)
        
        # Adjust for format merges where yt-dlp might produce a slightly different filename/extension
        if not os.path.exists(filename):
            base_id = info.get('id')
            if base_id:
                for f in os.listdir(download_dir):
                    if f.startswith(base_id):
                        filename = os.path.join(download_dir, f)
                        break
                        
        if not os.path.exists(filename):
            raise FileNotFoundError(f"Could not find downloaded file for Reel ID {info.get('id')}")
            
        return {
            'filepath': filename,
            'title': info.get('title') or '',
            'description': info.get('description') or info.get('title') or '',
            'uploader': info.get('uploader') or info.get('channel') or 'unknown_creator',
            'duration': info.get('duration') or 0,
            'thumbnail_url': info.get('thumbnail') or (info.get('thumbnails', [{}])[0].get('url') if info.get('thumbnails') else ''),
        }

async def download_reel(url: str, download_dir: str, cookies_browser: Optional[str] = None) -> Dict[str, Any]:
    loop = asyncio.get_running_loop()
    with ThreadPoolExecutor() as pool:
        return await loop.run_in_executor(pool, _download_video_sync, url, download_dir, cookies_browser)

def analyze_video_with_gemini(
    filepath: str, 
    caption: str, 
    model: str = "gemini-3.5-flash",
    api_key: Optional[str] = None
) -> ReelNote:
    if api_key:
        client = genai.Client(api_key=api_key)
    else:
        client = genai.Client()
    
    # Upload to Gemini Files API
    print(f"Uploading file {filepath} to Gemini Files API...")
    myfile = client.files.upload(file=filepath)
    print(f"Uploaded successfully. File URI: {myfile.uri}. Waiting for it to become ACTIVE...")
    
    try:
        # Wait until the file is active
        retries = 30
        while myfile.state == "PROCESSING" and retries > 0:
            time.sleep(2)
            myfile = client.files.get(name=myfile.name)
            retries -= 1
            
        if myfile.state != "ACTIVE":
            raise Exception(f"Gemini File state failed to reach ACTIVE (current state: {myfile.state})")
            
        print("Gemini File is ACTIVE. Requesting structured analysis...")
        
        prompt = (
            f"You are Ingestagram AI, an expert knowledge extraction agent.\n"
            f"Your task is to analyze the attached Instagram Reel video and its description/caption, "
            f"then extract and organize all useful information into structured notes.\n\n"
            f"Original Caption/Description:\n{caption}\n\n"
            f"Please generate the output strictly following the JSON schema provided."
        )
        
        interaction = client.interactions.create(
            model=model,
            input=[
                {"type": "text", "text": prompt},
                {"type": "video", "uri": myfile.uri, "mime_type": myfile.mime_type}
            ],
            response_format={
                "type": "text",
                "mime_type": "application/json",
                "schema": ReelNote.model_json_schema()
            }
        )
        
        # Parse and return structured note
        return ReelNote.model_validate_json(interaction.output_text)
        
    finally:
        # Clean up files in Gemini
        try:
            print(f"Deleting remote file {myfile.name} from Gemini...")
            client.files.delete(name=myfile.name)
        except Exception as e:
            print(f"Failed to delete file from Gemini storage: {e}")

async def process_reel_url(
    url: str, 
    db_path: str = "notes.db", 
    cookies_browser: Optional[str] = None,
    api_key: Optional[str] = None
) -> Dict[str, Any]:
    """Downloads an Instagram Reel, extracts information with Gemini, saves to SQLite DB, and returns the note details."""
    import database
    
    with tempfile.TemporaryDirectory() as temp_dir:
        # Step 1: Download
        print(f"Starting download for Reel: {url} (cookies from: {cookies_browser})")
        meta = await download_reel(url, temp_dir, cookies_browser)
        filepath = meta['filepath']
        
        try:
            # Step 2: Analyze with Gemini
            note_ai = analyze_video_with_gemini(filepath, meta['description'], api_key=api_key)
            
            # Step 3: Save to Database
            note_id = database.save_note(
                url=url,
                title=meta['title'],
                description=meta['description'],
                uploader=meta['uploader'],
                duration=meta['duration'],
                thumbnail_url=meta['thumbnail_url'],
                ai_notes=note_ai.full_structured_note,
                category=note_ai.category,
                tags=note_ai.tags,
                db_path=db_path
            )
            
            # Return details of the saved note
            return {
                'id': note_id,
                'url': url,
                'title': meta['title'],
                'description': meta['description'],
                'uploader': meta['uploader'],
                'duration': meta['duration'],
                'thumbnail_url': meta['thumbnail_url'],
                'ai_notes': note_ai.full_structured_note,
                'category': note_ai.category,
                'tags': note_ai.tags
            }
            
        finally:
            # Ensure local video cleanup happens immediately
            if os.path.exists(filepath):
                try:
                    os.remove(filepath)
                    print(f"Cleaned up local video file: {filepath}")
                except Exception as e:
                    print(f"Error removing local file: {e}")

async def process_uploaded_file(
    filepath: str, 
    original_filename: str, 
    db_path: str = "notes.db",
    api_key: Optional[str] = None
) -> Dict[str, Any]:
    """Processes an uploaded video file, extracts notes with Gemini, and saves to SQLite DB."""
    import database
    import uuid
    
    # Generate a unique pseudo-URL for key constraints
    pseudo_url = f"file://{original_filename}-{uuid.uuid4().hex[:8]}"
    
    # Extract clean title from filename
    base_title = os.path.splitext(original_filename)[0].replace('_', ' ').replace('-', ' ').title()
    
    try:
        # Analyze with Gemini
        note_ai = analyze_video_with_gemini(filepath, f"Local upload: {base_title}", api_key=api_key)
        
        # Save to Database
        note_id = database.save_note(
            url=pseudo_url,
            title=base_title,
            description=f"Uploaded video file: {original_filename}",
            uploader="local_user",
            duration=0,
            thumbnail_url="",
            ai_notes=note_ai.full_structured_note,
            category=note_ai.category,
            tags=note_ai.tags,
            db_path=db_path
        )
        
        return {
            'id': note_id,
            'url': pseudo_url,
            'title': base_title,
            'description': f"Uploaded video file: {original_filename}",
            'uploader': "local_user",
            'duration': 0,
            'thumbnail_url': "",
            'ai_notes': note_ai.full_structured_note,
            'category': note_ai.category,
            'tags': note_ai.tags
        }
    finally:
        # Ensure local uploaded file is cleaned up after processing
        if os.path.exists(filepath):
            try:
                os.remove(filepath)
                print(f"Cleaned up uploaded file: {filepath}")
            except Exception as e:
                print(f"Error removing uploaded file: {e}")

