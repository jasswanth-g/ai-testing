import sqlite3
import json
from typing import List, Dict, Any, Optional

DB_FILE = "notes.db"

def get_db_connection(db_path: str = DB_FILE) -> sqlite3.Connection:
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    return conn

def init_db(db_path: str = DB_FILE):
    """Initializes the SQLite database schema."""
    conn = get_db_connection(db_path)
    cursor = conn.cursor()
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS notes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            url TEXT UNIQUE NOT NULL,
            title TEXT,
            description TEXT,
            uploader TEXT,
            duration INTEGER,
            thumbnail_url TEXT,
            ai_notes TEXT NOT NULL,
            category TEXT,
            tags TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)
    conn.commit()
    conn.close()

def save_note(
    url: str,
    title: Optional[str],
    description: Optional[str],
    uploader: Optional[str],
    duration: Optional[int],
    thumbnail_url: Optional[str],
    ai_notes: str,
    category: Optional[str],
    tags: Optional[List[str]],
    db_path: str = DB_FILE
) -> int:
    """Saves a processed note to the database. Overwrites if URL already exists."""
    conn = get_db_connection(db_path)
    cursor = conn.cursor()
    tags_str = ",".join(tags) if tags else ""
    
    cursor.execute("""
        INSERT INTO notes (url, title, description, uploader, duration, thumbnail_url, ai_notes, category, tags)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(url) DO UPDATE SET
            title=excluded.title,
            description=excluded.description,
            uploader=excluded.uploader,
            duration=excluded.duration,
            thumbnail_url=excluded.thumbnail_url,
            ai_notes=excluded.ai_notes,
            category=excluded.category,
            tags=excluded.tags,
            created_at=CURRENT_TIMESTAMP
    """, (url, title, description, uploader, duration, thumbnail_url, ai_notes, category, tags_str))
    
    note_id = cursor.lastrowid
    # If ON CONFLICT was triggered and updated the row, lastrowid might be 0 or check row_id
    if not note_id or note_id == 0:
        cursor.execute("SELECT id FROM notes WHERE url = ?", (url,))
        row = cursor.fetchone()
        if row:
            note_id = row['id']
            
    conn.commit()
    conn.close()
    return note_id

def get_notes(
    search_query: Optional[str] = None,
    category: Optional[str] = None,
    tag: Optional[str] = None,
    db_path: str = DB_FILE
) -> List[Dict[str, Any]]:
    """Retrieves all notes matching optional filters (search query, category, tag)."""
    conn = get_db_connection(db_path)
    cursor = conn.cursor()
    
    query = "SELECT * FROM notes"
    params = []
    conditions = []
    
    if search_query:
        # Search in title, description, category, tags, and AI notes
        conditions.append("(title LIKE ? OR description LIKE ? OR ai_notes LIKE ? OR category LIKE ? OR tags LIKE ?)")
        search_param = f"%{search_query}%"
        params.extend([search_param] * 5)
        
    if category:
        conditions.append("category = ?")
        params.append(category)
        
    if tag:
        # Since tags are stored as comma-separated values, search with wildcard
        conditions.append("(tags LIKE ? OR tags = ? OR tags LIKE ? OR tags LIKE ?)")
        params.extend([f"%,{tag},%", tag, f"{tag},%", f"%,{tag}"])
        
    if conditions:
        query += " WHERE " + " AND ".join(conditions)
        
    query += " ORDER BY created_at DESC"
    
    cursor.execute(query, params)
    rows = cursor.fetchall()
    
    notes = []
    for r in rows:
        note_dict = dict(r)
        note_dict['tags'] = [t.strip() for t in r['tags'].split(',')] if r['tags'] else []
        notes.append(note_dict)
        
    conn.close()
    return notes

def get_note(note_id: int, db_path: str = DB_FILE) -> Optional[Dict[str, Any]]:
    """Retrieves a single note by ID."""
    conn = get_db_connection(db_path)
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM notes WHERE id = ?", (note_id,))
    row = cursor.fetchone()
    conn.close()
    
    if row:
        note_dict = dict(row)
        note_dict['tags'] = [t.strip() for t in row['tags'].split(',')] if row['tags'] else []
        return note_dict
    return None

def delete_note(note_id: int, db_path: str = DB_FILE) -> bool:
    """Deletes a note by ID."""
    conn = get_db_connection(db_path)
    cursor = conn.cursor()
    cursor.execute("DELETE FROM notes WHERE id = ?", (note_id,))
    affected = cursor.rowcount
    conn.commit()
    conn.close()
    return affected > 0

def get_all_categories(db_path: str = DB_FILE) -> List[str]:
    """Retrieves a list of all distinct categories in the database."""
    conn = get_db_connection(db_path)
    cursor = conn.cursor()
    cursor.execute("SELECT DISTINCT category FROM notes WHERE category IS NOT NULL AND category != '' ORDER BY category ASC")
    rows = cursor.fetchall()
    conn.close()
    return [r['category'] for r in rows]

def get_all_tags(db_path: str = DB_FILE) -> List[str]:
    """Retrieves a list of all distinct tags in the database."""
    conn = get_db_connection(db_path)
    cursor = conn.cursor()
    cursor.execute("SELECT tags FROM notes WHERE tags IS NOT NULL AND tags != ''")
    rows = cursor.fetchall()
    conn.close()
    
    all_tags = set()
    for r in rows:
        for t in r['tags'].split(','):
            tag = t.strip()
            if tag:
                all_tags.add(tag)
    return sorted(list(all_tags))
