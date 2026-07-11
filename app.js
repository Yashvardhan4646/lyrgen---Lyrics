// Flat Lyrics Finder - Main Application Logic

document.addEventListener("DOMContentLoaded", () => {
  // --- APPLICATION STATE ---
  const state = {
    searchResults: [],
    currentSong: null,
    fontSize: 18,
    lineHeight: 1.8,
    isPlayingAudio: false
  };

  // --- DOM ELEMENTS ---
  // Search Controls
  const searchInput = document.getElementById("search-input");
  const searchBtn = document.getElementById("search-btn");
  const searchClear = document.getElementById("search-clear");
  const searchResults = document.getElementById("search-results");
  const suggestionTags = document.querySelectorAll(".suggestion-tag");

  // Reader Pane
  const readerSplash = document.getElementById("reader-splash");
  const readerActive = document.getElementById("reader-active");
  const activeTitle = document.getElementById("active-title");
  const activeSubtitle = document.getElementById("active-subtitle");
  const activeMetadataBadges = document.getElementById("active-metadata-badges");
  const lyricsDisplay = document.getElementById("lyrics-display");
  const lyricsViewport = document.getElementById("lyrics-viewport");

  // Reader Actions & Toolbar
  const actionCopy = document.getElementById("action-copy");
  const actionDownload = document.getElementById("action-download");
  const fontDecrease = document.getElementById("font-decrease");
  const fontIncrease = document.getElementById("font-increase");
  const fontSizeVal = document.getElementById("font-size-val");
  const lhDecrease = document.getElementById("lh-decrease");
  const lhIncrease = document.getElementById("lh-increase");
  const lhVal = document.getElementById("lh-val");

  // Audio Preview Player
  const audioPlayerContainer = document.getElementById("audio-player-container");
  const audioPreviewElement = document.getElementById("audio-preview-element");
  const btnAudioPlay = document.getElementById("btn-audio-play");
  const audioTime = document.getElementById("audio-time");
  const waveIndicator = document.getElementById("wave-indicator");

  // Toast Container
  const toastContainer = document.getElementById("toast-container");

  // --- INITIALIZATION ---
  setupSearchHandlers();
  setupReaderControls();
  setupAudioPlayer();

  // --- SONG FINDER LOGIC ---
  function setupSearchHandlers() {
    // Basic search actions
    searchBtn.addEventListener("click", performSearch);
    searchInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") performSearch();
    });

    // Suggestion tags quick search
    suggestionTags.forEach(tag => {
      tag.addEventListener("click", () => {
        searchInput.value = tag.textContent;
        toggleClearButton();
        performSearch();
      });
    });

    // Input text changed listeners (for clear button)
    searchInput.addEventListener("input", toggleClearButton);
    
    // Clear search button action
    searchClear.addEventListener("click", () => {
      searchInput.value = "";
      toggleClearButton();
      searchInput.focus();
    });
  }

  function toggleClearButton() {
    if (searchInput.value.trim().length > 0) {
      searchClear.classList.remove("hidden");
    } else {
      searchClear.classList.add("hidden");
    }
  }

  async function performSearch() {
    const query = searchInput.value.trim();
    if (!query) {
      showToast("Please enter a search query", "error");
      return;
    }

    // Show loading spinner
    searchResults.innerHTML = `
      <div class="loading-state">
        <div class="spinner"></div>
        <p>Searching database and iTunes libraries...</p>
      </div>
    `;

    try {
      // 1. Search local curated database first
      const localMatches = searchLocalSongs(query);
      
      // 2. Fetch from iTunes search API for online results
      const response = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(query)}&entity=song&limit=15`);
      let iTunesMatches = [];
      if (response.ok) {
        const data = await response.json();
        iTunesMatches = data.results || [];
      }

      // 3. Merge results, filtering out iTunes duplicates if they are already in the local database
      const mergedResults = [...localMatches.map(s => ({ ...s, isLocal: true }))];
      
      iTunesMatches.forEach(it => {
        const isDuplicate = localMatches.some(loc => 
          loc.title.toLowerCase() === it.trackName.toLowerCase() && 
          loc.artist.toLowerCase() === it.artistName.toLowerCase()
        );
        if (!isDuplicate) {
          mergedResults.push({
            id: `itunes_${it.trackId}`,
            title: it.trackName,
            artist: it.artistName,
            album: it.collectionName || "Single",
            year: it.releaseDate ? new Date(it.releaseDate).getFullYear().toString() : "N/A",
            genre: it.primaryGenreName || "Pop",
            artwork: it.artworkUrl60 || it.artworkUrl100,
            previewUrl: it.previewUrl,
            isLocal: false
          });
        }
      });

      state.searchResults = mergedResults;
      renderSearchResults();
    } catch (err) {
      console.error("Search failed:", err);
      // Fallback: render only local matches if offline
      const localMatches = searchLocalSongs(query);
      state.searchResults = localMatches.map(s => ({ ...s, isLocal: true }));
      renderSearchResults();
      showToast("Offline search mode active", "error");
    }
  }

  function renderSearchResults() {
    searchResults.innerHTML = "";
    
    if (state.searchResults.length === 0) {
      searchResults.innerHTML = `
        <div class="no-results">
          <span style="font-size: 2rem; font-family: monospace;">∅</span>
          <p>No songs found.<br>Try adjusting your search terms.</p>
        </div>
      `;
      return;
    }

    state.searchResults.forEach(song => {
      const card = document.createElement("div");
      card.className = "song-card";
      if (state.currentSong && state.currentSong.id === song.id) {
        card.classList.add("selected");
      }

      const artworkHtml = song.artwork 
        ? `<img src="${song.artwork}" alt="${song.album}">`
        : `<div class="song-artwork-fallback">♫</div>`;

      card.innerHTML = `
        <div class="song-artwork">
          ${artworkHtml}
        </div>
        <div class="song-info">
          <div class="song-title">${song.title}</div>
          <div class="song-artist">${song.artist}</div>
          <span class="song-source-badge">${song.isLocal ? "Database" : "iTunes"}</span>
        </div>
      `;

      card.addEventListener("click", () => {
        // Toggle selected state in list
        document.querySelectorAll(".song-card").forEach(c => c.classList.remove("selected"));
        card.classList.add("selected");
        loadSongLyrics(song);
      });

      searchResults.appendChild(card);
    });
  }

  async function loadSongLyrics(song) {
    // Reset reader status
    stopAudioPreview();
    
    state.currentSong = song;
    
    // Toggle active reader pane
    readerSplash.classList.add("hidden");
    readerActive.classList.remove("hidden");

    // Populate metadata title
    activeTitle.textContent = song.title;
    activeSubtitle.textContent = song.artist;

    // Set initial badges with source fetching status
    activeMetadataBadges.innerHTML = `
      <span class="metadata-badge">Album: ${song.album}</span>
      <span class="metadata-badge">Year: ${song.year}</span>
      <span class="metadata-badge">Genre: ${song.genre}</span>
      <span id="lyric-source-badge" class="metadata-badge" style="border-color: var(--accent); color: var(--accent);">Source: Fetching...</span>
    `;

    // 1. Check local database
    if (song.isLocal) {
      renderLyricsInContainer(song.lyrics);
      updateSourceBadge("Curated Database");
      hideAudioPlayer();
      showToast("Lyrics loaded from local database", "success");
      return;
    }

    // 2. Multi-API Lookup
    hideAudioPlayer();
    
    // Query parameters
    const artistEscaped = encodeURIComponent(song.artist);
    const titleEscaped = encodeURIComponent(song.title);
    
    // Step A: Check LRCLIB
    renderLyricsLoading("LRCLIB Database");
    let lyricsResolved = false;

    try {
      const lrclibUrl = `https://lrclib.net/api/get?artist_name=${artistEscaped}&track_name=${titleEscaped}`;
      const res = await fetch(lrclibUrl);
      if (res.ok) {
        const data = await res.json();
        
        if (data.instrumental) {
          song.lyrics = "[Instrumental Track - No Lyrics]";
          renderLyricsInContainer(song.lyrics);
          updateSourceBadge("LRCLIB (Instrumental)");
          lyricsResolved = true;
          showToast("Instrumental metadata retrieved", "success");
        } else if (data.plainLyrics) {
          song.lyrics = data.plainLyrics;
          renderLyricsInContainer(data.plainLyrics);
          updateSourceBadge("LRCLIB");
          lyricsResolved = true;
          showToast("Lyrics resolved from LRCLIB", "success");
        } else if (data.syncedLyrics) {
          const plain = data.syncedLyrics.replace(/\[\d+:\d+\.\d+\]/g, "").trim();
          song.lyrics = plain;
          renderLyricsInContainer(plain);
          updateSourceBadge("LRCLIB (LRC format)");
          lyricsResolved = true;
          showToast("Lyrics parsed from LRCLIB", "success");
        }
      }
    } catch (err) {
      console.warn("LRCLIB API request failed, trying secondary fallback:", err);
    }

    // Step B: Check lyrics.ovh if LRCLIB failed
    if (!lyricsResolved) {
      renderLyricsLoading("Lyrics.ovh Library");
      try {
        const ovhUrl = `https://api.lyrics.ovh/v1/${artistEscaped}/${titleEscaped}`;
        const res = await fetch(ovhUrl);
        if (res.ok) {
          const data = await res.json();
          if (data.lyrics) {
            let formattedLyrics = data.lyrics;
            if (formattedLyrics.startsWith("Paroles de la chanson")) {
              formattedLyrics = formattedLyrics.split("\n").slice(2).join("\n");
            }
            song.lyrics = formattedLyrics;
            renderLyricsInContainer(formattedLyrics);
            updateSourceBadge("Lyrics.ovh");
            lyricsResolved = true;
            showToast("Lyrics resolved from Lyrics.ovh fallback", "success");
          }
        }
      } catch (err) {
        console.warn("Secondary Lyrics.ovh request failed:", err);
      }
    }

    // Step C: If both APIs failed
    if (!lyricsResolved) {
      renderLyricsNotFound(song);
      updateSourceBadge("Unresolved", true);
    }

    // Check if song has iTunes audio preview
    if (song.previewUrl) {
      showAudioPlayer(song.previewUrl);
    }
  }

  function updateSourceBadge(sourceName, isError = false) {
    const badge = document.getElementById("lyric-source-badge");
    if (badge) {
      badge.textContent = `Source: ${sourceName}`;
      if (isError) {
        badge.style.borderColor = "var(--error)";
        badge.style.color = "var(--error)";
      } else {
        badge.style.borderColor = "var(--success)";
        badge.style.color = "var(--success)";
      }
    }
  }

  function renderLyricsInContainer(lyricsText) {
    lyricsDisplay.innerHTML = "";
    const lines = lyricsText.split("\n");
    let htmlContent = "";
    
    lines.forEach((line, index) => {
      const trimmed = line.trim();
      if (!trimmed) {
        htmlContent += `<br>`;
        return;
      }
      
      // Format section headings differently
      if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
        htmlContent += `<span class="lyrics-section-header">${trimmed}</span>`;
      } else {
        htmlContent += `<span class="lyrics-line" data-line-index="${index}">${line}</span>`;
      }
    });

    lyricsDisplay.innerHTML = htmlContent;
    lyricsViewport.scrollTop = 0;
  }

  function renderLyricsLoading(sourceName) {
    lyricsDisplay.innerHTML = `
      <div class="loading-state" style="height: 300px;">
        <div class="spinner"></div>
        <p>Connecting to ${sourceName}...</p>
      </div>
    `;
  }

  function renderLyricsNotFound(song) {
    lyricsDisplay.innerHTML = `
      <div class="no-results" style="height: 350px; justify-content: center;">
        <span style="font-size: 3rem; font-family: monospace;">🛈</span>
        <h3 style="margin-top: 1rem; text-transform: uppercase;">Lyrics Not Found</h3>
        <p style="margin-top: 0.5rem; max-width: 450px; font-size: 0.875rem; line-height: 1.6;">
          We couldn't retrieve official lyrics for "<strong>${song.title}</strong>" from public APIs.<br>
          Checked libraries: <strong>LRCLIB</strong> & <strong>Lyrics.ovh</strong>.<br>
          Please verify spelling or search for another track.
        </p>
      </div>
    `;
  }

  // --- READER CONTROLS (TOOLBAR & ACTIONS) ---
  function setupReaderControls() {
    // Copy to clipboard
    actionCopy.addEventListener("click", () => {
      if (!state.currentSong || !state.currentSong.lyrics) return;
      
      navigator.clipboard.writeText(state.currentSong.lyrics)
        .then(() => {
          showToast("Lyrics copied to clipboard!", "success");
        })
        .catch(err => {
          console.error("Copy failed:", err);
          showToast("Failed to copy lyrics", "error");
        });
    });

    // Download text file
    actionDownload.addEventListener("click", () => {
      if (!state.currentSong || !state.currentSong.lyrics) return;
      
      const element = document.createElement("a");
      const file = new Blob([state.currentSong.lyrics], { type: 'text/plain' });
      element.href = URL.createObjectURL(file);
      element.download = `${state.currentSong.artist} - ${state.currentSong.title} Lyrics.txt`.replace(/\s+/g, '_');
      document.body.appendChild(element);
      element.click();
      document.body.removeChild(element);
      showToast("Download started", "success");
    });

    // Font adjustments
    fontIncrease.addEventListener("click", () => {
      if (state.fontSize < 36) {
        state.fontSize += 2;
        updateTypography();
      }
    });

    fontDecrease.addEventListener("click", () => {
      if (state.fontSize > 12) {
        state.fontSize -= 2;
        updateTypography();
      }
    });

    // Line height adjustments
    lhIncrease.addEventListener("click", () => {
      if (state.lineHeight < 3.0) {
        state.lineHeight = parseFloat((state.lineHeight + 0.2).toFixed(1));
        updateTypography();
      }
    });

    lhDecrease.addEventListener("click", () => {
      if (state.lineHeight > 1.2) {
        state.lineHeight = parseFloat((state.lineHeight - 0.2).toFixed(1));
        updateTypography();
      }
    });
  }

  function updateTypography() {
    lyricsDisplay.style.fontSize = `${state.fontSize}px`;
    lyricsDisplay.style.lineHeight = `${state.lineHeight}`;
    fontSizeVal.textContent = `${state.fontSize}px`;
    lhVal.textContent = `${state.lineHeight}`;
  }

  // --- AUDIO PREVIEW CONTROLS ---
  function setupAudioPlayer() {
    btnAudioPlay.addEventListener("click", toggleAudioPreview);
    
    audioPreviewElement.addEventListener("timeupdate", () => {
      const cur = audioPreviewElement.currentTime;
      const dur = audioPreviewElement.duration || 30;
      
      const formatTime = (time) => {
        const mins = Math.floor(time / 60);
        const secs = Math.floor(time % 60);
        return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
      };

      audioTime.textContent = `${formatTime(cur)} / ${formatTime(dur)}`;
    });

    audioPreviewElement.addEventListener("ended", () => {
      stopAudioPreview();
    });
  }

  function showAudioPlayer(url) {
    audioPlayerContainer.classList.remove("hidden");
    audioPreviewElement.src = url;
    audioPreviewElement.load();
    btnAudioPlay.textContent = "Play Preview";
  }

  function hideAudioPlayer() {
    audioPlayerContainer.classList.add("hidden");
    stopAudioPreview();
  }

  function toggleAudioPreview() {
    if (state.isPlayingAudio) {
      stopAudioPreview();
    } else {
      playAudioPreview();
    }
  }

  function playAudioPreview() {
    audioPreviewElement.play()
      .then(() => {
        state.isPlayingAudio = true;
        btnAudioPlay.textContent = "Pause Preview";
        btnAudioPlay.style.borderColor = "var(--error)";
        btnAudioPlay.style.backgroundColor = "var(--bg-primary)";
        waveIndicator.classList.add("preview-playing");
      })
      .catch(err => {
        console.error("Audio playback failed:", err);
        showToast("Audio playback blocked by browser policies", "error");
      });
  }

  function stopAudioPreview() {
    audioPreviewElement.pause();
    state.isPlayingAudio = false;
    btnAudioPlay.textContent = "Play Preview";
    btnAudioPlay.style.borderColor = "var(--accent)";
    btnAudioPlay.style.backgroundColor = "var(--accent)";
    waveIndicator.classList.remove("preview-playing");
  }

  // --- TOAST NOTIFICATIONS ---
  let toastTimeout = null;
  function showToast(message, type = "success") {
    toastContainer.className = "toast";
    if (type === "error") {
      toastContainer.classList.add("toast-error");
    }
    
    toastContainer.innerHTML = `
      <span>${type === "error" ? "⚠" : "✓"}</span>
      <span>${message}</span>
    `;

    toastContainer.classList.remove("hidden");

    if (toastTimeout) clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => {
      toastContainer.classList.add("hidden");
    }, 3000);
  }
});
