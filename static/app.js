// Ingestagram - Frontend Application Logic

// State Management
let state = {
    notes: [],
    categories: [],
    tags: [],
    activeCategory: 'all',
    activeTag: null,
    searchQuery: ''
};

// DOM Elements
const ingestForm = document.getElementById('ingest-form');
const reelUrlInput = document.getElementById('reel-url');
const ingestBtn = document.getElementById('ingest-btn');
const searchInput = document.getElementById('search-input');
const statsSummary = document.getElementById('stats-summary');
const notesGrid = document.getElementById('notes-grid');
const emptyState = document.getElementById('empty-state');
const loadingOverlay = document.getElementById('loading-overlay');

// File Upload Elements
const uploadForm = document.getElementById('upload-form');
const dropZone = document.getElementById('drop-zone');
const reelFileInput = document.getElementById('reel-file');
const uploadBtn = document.getElementById('upload-btn');
const dropZoneText = document.getElementById('drop-zone-text');
const dropZoneIcon = document.getElementById('drop-zone-icon');

// Modal Elements
const detailsModal = document.getElementById('details-modal');
const modalCloseBtn = document.getElementById('close-modal-btn');
const deleteNoteBtn = document.getElementById('delete-note-btn');
const modalSourceLink = document.getElementById('modal-source-link');
const modalCategory = document.getElementById('modal-category');
const modalTitle = document.getElementById('modal-title');
const modalUploader = document.getElementById('modal-uploader');
const modalDuration = document.getElementById('modal-duration');
const modalDate = document.getElementById('modal-date');
const modalSummary = document.getElementById('modal-summary');
const modalAiNotes = document.getElementById('modal-ai-notes');
const modalThumbnail = document.getElementById('modal-thumbnail');
const modalThumbnailWrapper = document.getElementById('modal-thumbnail-wrapper');
const modalKeyPoints = document.getElementById('modal-key-points');
const modalActionItems = document.getElementById('modal-action-items');
const modalActionItemsWrapper = document.getElementById('modal-action-items-wrapper');
const modalCode = document.getElementById('modal-code');
const modalCodeWrapper = document.getElementById('modal-code-wrapper');
const modalTags = document.getElementById('modal-tags');

// Active note details being viewed
let activeNoteId = null;

// Initialize App
document.addEventListener('DOMContentLoaded', () => {
    // Configure marked options
    if (window.marked) {
        marked.setOptions({
            gfm: true,
            breaks: true
        });
    }
    
    // Initial fetch
    fetchNotes();
    fetchFilterData();
    
    // Event Listeners
    ingestForm.addEventListener('submit', handleIngest);
    searchInput.addEventListener('input', debounce(handleSearch, 300));
    modalCloseBtn.addEventListener('click', closeModal);
    document.querySelector('.modal-backdrop').addEventListener('click', closeModal);
    deleteNoteBtn.addEventListener('click', handleDeleteNote);
    
    // File Upload Setup
    if (dropZone && reelFileInput) {
        dropZone.addEventListener('click', () => reelFileInput.click());
        
        reelFileInput.addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (file) {
                showSelectedFile(file.name);
            }
        });
        
        // Drag and Drop
        ['dragenter', 'dragover'].forEach(eventName => {
            dropZone.addEventListener(eventName, (e) => {
                e.preventDefault();
                dropZone.classList.add('dragover');
            }, false);
        });
        
        ['dragleave', 'drop'].forEach(eventName => {
            dropZone.addEventListener(eventName, (e) => {
                e.preventDefault();
                dropZone.classList.remove('dragover');
            }, false);
        });
        
        dropZone.addEventListener('drop', (e) => {
            const dt = e.dataTransfer;
            const file = dt.files[0];
            if (file) {
                reelFileInput.files = dt.files;
                showSelectedFile(file.name);
            }
        });
    }
    
    if (uploadForm) {
        uploadForm.addEventListener('submit', handleUpload);
    }
    
    // API Key Setup
    const geminiApiKeyInput = document.getElementById('gemini-api-key');
    if (geminiApiKeyInput) {
        geminiApiKeyInput.value = localStorage.getItem('gemini_api_key') || '';
        geminiApiKeyInput.addEventListener('input', (e) => {
            localStorage.setItem('gemini_api_key', e.target.value.trim());
        });
    }
    
    // Initial Lucide Icon invocation
    lucide.createIcons();
});

// Helper: Debounce function to limit rapid API searches
def = void 0;
function debounce(func, wait) {
    let timeout;
    return function executedFunction(...args) {
        const later = () => {
            clearTimeout(timeout);
            func(...args);
        };
        clearTimeout(timeout);
        timeout = setTimeout(later, wait);
    };
}

// Fetch Notes from API
async function fetchNotes() {
    try {
        let url = '/api/notes';
        const params = [];
        
        if (state.searchQuery) {
            params.push(`search=${encodeURIComponent(state.searchQuery)}`);
        }
        if (state.activeCategory !== 'all') {
            params.push(`category=${encodeURIComponent(state.activeCategory)}`);
        }
        if (state.activeTag) {
            params.push(`tag=${encodeURIComponent(state.activeTag)}`);
        }
        
        if (params.length > 0) {
            url += '?' + params.join('&');
        }
        
        const response = await fetch(url);
        if (!response.ok) throw new Error("Failed to fetch notes");
        
        state.notes = await response.json();
        renderNotesGrid();
        
        // Update total notes count badge
        statsSummary.textContent = `${state.notes.length} Note${state.notes.length !== 1 ? 's' : ''} Ingested`;
    } catch (err) {
        console.error("Error loading notes:", err);
    }
}

// Fetch Categories and Tags for Filters
async function fetchFilterData() {
    try {
        // Categories
        const catRes = await fetch('/api/categories');
        state.categories = await catRes.json();
        
        // Tags
        const tagRes = await fetch('/api/tags');
        state.tags = await tagRes.json();
        
        renderFilters();
    } catch (err) {
        console.error("Error loading filters:", err);
    }
}

// Render the Main Grid of Notes
function renderNotesGrid() {
    notesGrid.innerHTML = '';
    
    if (state.notes.length === 0) {
        emptyState.classList.remove('hidden');
        return;
    }
    
    emptyState.classList.add('hidden');
    
    state.notes.forEach(note => {
        const card = document.createElement('div');
        card.className = 'note-card';
        card.addEventListener('click', () => openNoteDetails(note.id));
        
        const categoryHtml = note.category ? `<span class="card-category">${note.category}</span>` : '<span></span>';
        const dateStr = new Date(note.created_at).toLocaleDateString(undefined, { 
            month: 'short', 
            day: 'numeric', 
            year: 'numeric' 
        });
        
        const durationStr = formatDuration(note.duration);
        
        // Formulate a card summary from either description or custom parsing
        const summary = note.description || "No caption description available.";
        
        card.innerHTML = `
            <div class="card-meta">
                ${categoryHtml}
                <span class="card-date">${dateStr}</span>
            </div>
            <h2>${note.title || 'Untitled Reel note'}</h2>
            <p class="card-summary">${summary}</p>
            <div class="card-footer">
                <span class="creator">
                    <i data-lucide="user" style="width: 0.85rem; height: 0.85rem;"></i>
                    @${note.uploader || 'unknown'}
                </span>
                <span class="duration">
                    <i data-lucide="clock" style="width: 0.85rem; height: 0.85rem;"></i>
                    ${durationStr}
                </span>
            </div>
        `;
        
        notesGrid.appendChild(card);
    });
    
    lucide.createIcons();
}

// Render Sidebar Filter Buttons and Tags Cloud
function renderFilters() {
    // Categories Sidebar list
    const categoryFilters = document.getElementById('category-filters');
    
    // Keep the "All Categories" button
    const allBtn = categoryFilters.querySelector('[data-category="all"]');
    allBtn.className = `filter-btn ${state.activeCategory === 'all' ? 'active' : ''}`;
    // Fetch count of all notes
    allBtn.querySelector('.filter-count').textContent = state.notes.length;
    
    // Remove dynamic filters previously rendered
    const dynamicButtons = categoryFilters.querySelectorAll('.dynamic-cat-btn');
    dynamicButtons.forEach(btn => btn.remove());
    
    // Sort and render other categories
    state.categories.forEach(cat => {
        // Calculate count in client or rely on API (simplifying to just show it or hide badge)
        // Let's count notes in current loaded list that match this category
        const count = state.notes.filter(n => n.category === cat).length;
        
        const btn = document.createElement('button');
        btn.className = `filter-btn dynamic-cat-btn ${state.activeCategory === cat ? 'active' : ''}`;
        btn.dataset.category = cat;
        btn.innerHTML = `
            <span class="filter-count">${count}</span>
            ${cat}
        `;
        btn.addEventListener('click', () => {
            selectCategory(cat);
        });
        categoryFilters.appendChild(btn);
    });
    
    // Tags Cloud
    const tagCloud = document.getElementById('tag-cloud');
    tagCloud.innerHTML = '';
    
    if (state.tags.length === 0) {
        tagCloud.innerHTML = '<span class="section-desc" style="margin: 0;">No tags available.</span>';
        return;
    }
    
    state.tags.forEach(tag => {
        const btn = document.createElement('button');
        btn.className = `tag-btn ${state.activeTag === tag ? 'active' : ''}`;
        btn.textContent = `#${tag}`;
        btn.addEventListener('click', () => {
            toggleTag(tag);
        });
        tagCloud.appendChild(btn);
    });
}

// Select a Category Filter
function selectCategory(category) {
    state.activeCategory = category;
    
    // Update active UI classes
    document.querySelectorAll('#category-filters .filter-btn').forEach(btn => {
        if (btn.dataset.category === category) {
            btn.classList.add('active');
        } else {
            btn.classList.remove('active');
        }
    });
    
    fetchNotes();
}

// Toggle a Tag Filter
function toggleTag(tag) {
    if (state.activeTag === tag) {
        state.activeTag = null;
    } else {
        state.activeTag = tag;
    }
    fetchNotes();
    fetchFilterData(); // Re-render tag cloud to update active status
}

// Handle Ingestion Form Submit
async function handleIngest(e) {
    e.preventDefault();
    const url = reelUrlInput.value.trim();
    const cookiesBrowserSelect = document.getElementById('cookies-browser');
    const browser = cookiesBrowserSelect ? cookiesBrowserSelect.value : 'none';
    if (!url) return;
    
    // Show Loading Screen
    showLoading();
    
    try {
        const apiKey = localStorage.getItem('gemini_api_key') || '';
        const response = await fetch('/api/ingest', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-Gemini-API-Key': apiKey
            },
            body: JSON.stringify({ url, browser })
        });
        
        const data = await response.json();
        
        if (data.success) {
            // Success! Reset input, hide loading, reload data, and open the note detail
            reelUrlInput.value = '';
            hideLoading();
            await fetchNotes();
            await fetchFilterData();
            
            // Auto open the new note
            if (data.note && data.note.id) {
                openNoteDetails(data.note.id);
            }
        } else {
            hideLoading();
            alert(`Ingestion Failed: ${data.error || 'Unknown error'}`);
        }
    } catch (err) {
        hideLoading();
        console.error("Ingestion request failed:", err);
        alert(`Failed to communicate with ingestion server. Please verify it's running.`);
    }
}

function showSelectedFile(fileName) {
    if (dropZoneText) {
        dropZoneText.textContent = `Selected: ${fileName}`;
        dropZoneText.style.color = '#e9d5ff'; // light purple
    }
    if (dropZoneIcon) {
        dropZoneIcon.setAttribute('data-lucide', 'check-circle-2');
        dropZoneIcon.style.color = 'var(--success-green)';
        lucide.createIcons();
    }
    if (uploadBtn) {
        uploadBtn.classList.remove('hidden');
    }
}

async function handleUpload(e) {
    e.preventDefault();
    const file = reelFileInput.files[0];
    if (!file) return;
    
    showLoading();
    
    // Customize loading text for upload
    const loaderP = document.querySelector('.loader-content p');
    const oldPText = loaderP.textContent;
    loaderP.textContent = "Uploading video file and compiling structured knowledge notes with Gemini 3.5 Flash...";
    
    const stepDl = document.getElementById('step-dl');
    if (stepDl) {
        stepDl.innerHTML = `<span class="step-dot"></span> Uploading video file...`;
        stepDl.className = 'step completed';
    }
    
    try {
        const formData = new FormData();
        formData.append('file', file);
        
        const apiKey = localStorage.getItem('gemini_api_key') || '';
        const response = await fetch('/api/upload', {
            method: 'POST',
            headers: {
                'X-Gemini-API-Key': apiKey
            },
            body: formData
        });
        
        const data = await response.json();
        
        // Restore loader text
        loaderP.textContent = oldPText;
        if (stepDl) {
            stepDl.innerHTML = `<span class="step-dot"></span> Downloading video file...`;
        }
        
        if (data.success) {
            // Reset upload form
            uploadForm.reset();
            if (dropZoneText) {
                dropZoneText.textContent = "Click to choose or drag & drop";
                dropZoneText.style.color = '';
            }
            if (dropZoneIcon) {
                dropZoneIcon.setAttribute('data-lucide', 'upload-cloud');
                dropZoneIcon.style.color = '';
                lucide.createIcons();
            }
            if (uploadBtn) {
                uploadBtn.classList.add('hidden');
            }
            
            hideLoading();
            await fetchNotes();
            await fetchFilterData();
            
            // Auto open the new note
            if (data.note && data.note.id) {
                openNoteDetails(data.note.id);
            }
        } else {
            hideLoading();
            alert(`Upload Processing Failed: ${data.error || 'Unknown error'}`);
        }
    } catch (err) {
        // Restore loader text
        loaderP.textContent = oldPText;
        if (stepDl) {
            stepDl.innerHTML = `<span class="step-dot"></span> Downloading video file...`;
        }
        hideLoading();
        console.error("Upload request failed:", err);
        alert(`Failed to upload file to the server. Please verify it's running.`);
    }
}


// Handle Real-time Search Input
function handleSearch(e) {
    state.searchQuery = e.target.value.trim();
    fetchNotes();
}

// Open Note Detail Modal
async function openNoteDetails(noteId) {
    activeNoteId = noteId;
    
    try {
        const response = await fetch(`/api/notes/${noteId}`);
        if (!response.ok) throw new Error("Could not load note details");
        
        const note = await response.json();
        
        // Populate modal data fields
        modalCategory.textContent = note.category || "General";
        modalTitle.textContent = note.title || "Instagram Reel Notes";
        modalUploader.textContent = `@${note.uploader || 'creator'}`;
        modalDuration.textContent = formatDuration(note.duration);
        
        const dateStr = new Date(note.created_at).toLocaleDateString(undefined, {
            month: 'long',
            day: 'numeric',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
        modalDate.textContent = dateStr;
        
        // Extract a clean Summary and Key Takeaways
        // We'll parse structured items by reading the note details
        // In order to make it rich, we'll ask Gemini to structure markdown with section tags
        // and we will render the main markdown block
        modalAiNotes.innerHTML = window.marked ? marked.parse(note.ai_notes) : note.ai_notes;
        
        // Populate source URL link
        modalSourceLink.href = note.url;
        
        // Thumbnail Image
        if (note.thumbnail_url) {
            modalThumbnail.src = note.thumbnail_url;
            modalThumbnailWrapper.classList.remove('hidden');
        } else {
            modalThumbnailWrapper.classList.add('hidden');
        }
        
        // We will parse the summary, key points, and action items dynamically from the AI output
        // or since they are fields in the note database? Oh! Let's check how we stored it.
        // Wait, in database.py, we only stored `ai_notes` (Markdown text), but let's check!
        // Yes, in database.py, save_note takes:
        // `ai_notes`, `category`, `tags`.
        // That means key points, action items, code blocks, etc. are written inside the `ai_notes` markdown!
        // Wait! Let's see: we should extract the summary, takeaways, and action items from the notes OR
        // we can dynamically parse them, OR we can display the full markdown beautifully.
        // Let's modify our details page to display:
        // - Main column: Full structured note markdown (which has all headings, takeaways, etc.).
        // - Sidebar Column: Thumbnail, category, original caption, metadata, and tags!
        // This is extremely robust and cleaner because all structured content is inside the Markdown.
        // Let's hide the empty boxes in the sidebar or extract sections from the Markdown if possible,
        // but displaying the full rendered notes Markdown in the main section is by far the most reliable,
        // and we can display the original caption description, uploader, tags, and duration in the sidebar.
        
        // Let's parse the Markdown to extract key points and action items if they exist under specific headers!
        // Let's write a simple helper that searches for sections in the markdown text:
        const markdownText = note.ai_notes;
        
        // Extract Executive Summary:
        // Let's find text before the first heading, or look for a Summary section.
        let summaryText = "";
        const summaryMatch = markdownText.match(/(?:#+\s+Executive Summary|#+\s+Summary)\s*\n+([^#\n]+(?:(?!\n#)\n[^#\n]+)*)/i);
        if (summaryMatch) {
            summaryText = summaryMatch[1].trim();
        } else {
            // Fallback: take first paragraph
            const firstPara = markdownText.split('\n\n').find(p => p.trim() && !p.trim().startsWith('#'));
            summaryText = firstPara ? firstPara.trim() : "No summary available.";
        }
        modalSummary.textContent = summaryText;
        
        // Extract Key Points:
        const keyPointsList = [];
        const keyPointsMatch = markdownText.match(/(?:#+\s+Key Takeaways|#+\s+Key Points|#+\s+Insights)\s*\n+([\s\S]*?)(?=\n#+|$)/i);
        if (keyPointsMatch) {
            const listItems = keyPointsMatch[1].match(/^\s*[\-\*]\s*(.+)$/gm);
            if (listItems) {
                listItems.forEach(item => {
                    keyPointsList.push(item.replace(/^\s*[\-\*]\s*/, '').trim());
                });
            }
        }
        
        renderBulletList(modalKeyPoints, keyPointsList.length > 0 ? keyPointsList : [
            "Comprehensive takeaways are outlined in the full note content."
        ]);
        
        // Extract Action Items:
        const actionItemsList = [];
        const actionItemsMatch = markdownText.match(/(?:#+\s+Action Items|#+\s+Actionable Steps|#+\s+Actionable Takeaways|#+\s+Tips)\s*\n+([\s\S]*?)(?=\n#+|$)/i);
        if (actionItemsMatch) {
            const listItems = actionItemsMatch[1].match(/^\s*[\-\*]\s*(.+)$/gm);
            if (listItems) {
                listItems.forEach(item => {
                    actionItemsList.push(item.replace(/^\s*[\-\*]\s*/, '').trim());
                });
            }
        }
        
        if (actionItemsList.length > 0) {
            renderBulletList(modalActionItems, actionItemsList);
            modalActionItemsWrapper.classList.remove('hidden');
        } else {
            modalActionItemsWrapper.classList.add('hidden');
        }
        
        // Extract Code or Recipes (fenced code blocks in markdown):
        const codeBlocks = [];
        const codeRegex = /```(\w*)\n([\s\S]*?)```/g;
        let match;
        while ((match = codeRegex.exec(markdownText)) !== null) {
            codeBlocks.push(match[0]);
        }
        
        if (codeBlocks.length > 0) {
            modalCode.innerHTML = window.marked ? marked.parse(codeBlocks.join('\n\n')) : `<pre><code>${codeBlocks.join('\n\n')}</code></pre>`;
            modalCodeWrapper.classList.remove('hidden');
        } else {
            modalCodeWrapper.classList.add('hidden');
        }
        
        // Populate tags
        modalTags.innerHTML = '';
        if (note.tags && note.tags.length > 0) {
            note.tags.forEach(t => {
                if (t.trim()) {
                    const span = document.createElement('span');
                    span.className = 'modal-tag';
                    span.textContent = `#${t.trim()}`;
                    modalTags.appendChild(span);
                }
            });
        } else {
            modalTags.innerHTML = '<span class="text-muted" style="font-size: 0.85rem;">No tags.</span>';
        }
        
        // Open Modal
        detailsModal.classList.remove('hidden');
        document.body.style.overflow = 'hidden'; // Lock background scroll
        
        lucide.createIcons();
    } catch (err) {
        console.error("Error opening note detail:", err);
        alert("Failed to load note details.");
    }
}

// Close Modal
function closeModal() {
    detailsModal.classList.add('hidden');
    document.body.style.overflow = 'auto'; // Restore scroll
    activeNoteId = null;
}

// Handle Delete Note
async function handleDeleteNote() {
    if (!activeNoteId) return;
    
    const confirmDelete = confirm("Are you sure you want to delete this ingestion note? This action cannot be undone.");
    if (!confirmDelete) return;
    
    try {
        const response = await fetch(`/api/notes/${activeNoteId}`, {
            method: 'DELETE'
        });
        
        if (response.ok) {
            closeModal();
            fetchNotes();
            fetchFilterData();
        } else {
            alert("Failed to delete note.");
        }
    } catch (err) {
        console.error("Delete request failed:", err);
    }
}

// UI Loading Overlay Animations
let loadingInterval;
function showLoading() {
    loadingOverlay.classList.remove('hidden');
    ingestBtn.disabled = true;
    ingestBtn.style.opacity = '0.6';
    
    // Reset steps
    const stepDl = document.getElementById('step-dl');
    const stepAi = document.getElementById('step-ai');
    const stepDb = document.getElementById('step-db');
    
    stepDl.className = 'step active';
    stepAi.className = 'step';
    stepDb.className = 'step';
    
    // Simulate step progress timestamps visually during processing
    let counter = 0;
    loadingInterval = setInterval(() => {
        counter += 2;
        if (counter >= 8 && counter < 20) {
            stepDl.className = 'step completed';
            stepAi.className = 'step active';
        } else if (counter >= 20) {
            stepAi.className = 'step completed';
            stepDb.className = 'step active';
        }
    }, 1000);
}

function hideLoading() {
    clearInterval(loadingInterval);
    loadingOverlay.classList.add('hidden');
    ingestBtn.disabled = false;
    ingestBtn.style.opacity = '1';
}

// Helpers
function formatDuration(secs) {
    if (!secs) return '0:00';
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
}

function renderBulletList(element, list) {
    element.innerHTML = '';
    list.forEach(item => {
        if (item.trim()) {
            const li = document.createElement('li');
            li.textContent = item;
            element.appendChild(li);
        }
    });
}
