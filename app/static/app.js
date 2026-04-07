const newsQueryInput = document.getElementById("news-query");
const newsSearchButton = document.getElementById("news-search-button");
const newsStatus = document.getElementById("news-status");
const articleList = document.getElementById("article-list");
const articleListLabel = document.getElementById("article-list-label");
const articleListCopy = document.getElementById("article-list-copy");

const form = document.getElementById("summary-form");
const submitButton = document.getElementById("submit-button");
const formStatus = document.getElementById("form-status");
const articleTextInput = document.getElementById("article_text");
const articleCharCount = document.getElementById("article-char-count");
const articleSourceUrlInput = document.getElementById("article-source-url");
const scrapeFullButton = document.getElementById("scrape-full-button");
const scrapeSummarizeButton = document.getElementById("scrape-summarize-button");
const articlePreviewPanel = document.getElementById("article-preview-panel");
const articlePreview = document.getElementById("article-preview");
const articlePreviewMeta = document.getElementById("article-preview-meta");
const articleToggleExpandBtn = document.getElementById("article-toggle-expand");
const instructionsInput = document.getElementById("summarize-instructions");

const headlineEl = document.getElementById("headline");
const summaryEl = document.getElementById("summary");
const angleEl = document.getElementById("angle");
const modelEl = document.getElementById("model");

const MIN_SUMMARIZE_CHARS = 50;
const PREVIEW_THRESHOLD = 560;

let articleBodyFull = "";

const escapeHTML = (value) =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

const isArticleEditorHidden = () => articleTextInput.classList.contains("is-hidden");

const syncArticleBodyFromVisibleEditor = () => {
  if (!isArticleEditorHidden()) {
    articleBodyFull = articleTextInput.value;
  }
};

const getArticleTextForSubmit = () => {
  syncArticleBodyFromVisibleEditor();
  return articleBodyFull.trim();
};

const setArticleBody = (text) => {
  articleBodyFull = String(text);
  const n = articleBodyFull.length;

  if (n <= PREVIEW_THRESHOLD) {
    articlePreviewPanel.classList.add("is-hidden");
    articleToggleExpandBtn.classList.add("is-hidden");
    articleTextInput.classList.remove("is-hidden");
    articleTextInput.value = articleBodyFull;
  } else {
    articlePreviewPanel.classList.remove("is-hidden");
    articleToggleExpandBtn.classList.remove("is-hidden");
    articleTextInput.classList.add("is-hidden");
    articleTextInput.value = articleBodyFull;
    const previewSlice = articleBodyFull.slice(0, PREVIEW_THRESHOLD);
    articlePreview.textContent = `${previewSlice.trimEnd()}…`;
    articlePreviewMeta.textContent = `Full article: ${n.toLocaleString()} characters. Only the preview above is shown; the complete text is still sent when you summarize.`;
    articleToggleExpandBtn.textContent = "Show full article";
  }
  updateArticleCharCount();
};

const updateArticleCharCount = () => {
  syncArticleBodyFromVisibleEditor();
  const len = articleBodyFull.length;
  articleCharCount.textContent = `${len.toLocaleString()} character${len === 1 ? "" : "s"}`;
  articleCharCount.classList.toggle("char-count--short", len > 0 && len < MIN_SUMMARIZE_CHARS);
  articleCharCount.classList.toggle("char-count--ready", len >= MIN_SUMMARIZE_CHARS);
};

const setScrapeButtonsDisabled = (disabled) => {
  scrapeFullButton.disabled = disabled;
  scrapeSummarizeButton.disabled = disabled;
};

const renderArticles = (query, articles) => {
  articleListLabel.textContent = `Available articles for "${query}"`;
  articleListCopy.textContent = "These are the fetched articles related to your search.";

  if (!articles.length) {
    articleList.innerHTML = `<p class="empty-state">No matching articles were returned for "${escapeHTML(query)}".</p>`;
    return;
  }

  articleList.innerHTML = articles
    .map((article, index) => {
      const description = escapeHTML(article.description || "No description available.");
      const sourceLine = escapeHTML([article.source, article.published_at].filter(Boolean).join(" • "));
      const title = escapeHTML(article.title);
      const url = escapeHTML(article.url);

      return `
        <article class="article-item">
          <div class="article-copy">
            <p class="article-meta">${sourceLine || "Unknown source"}</p>
            <h3>${title}</h3>
            <p>${description}</p>
          </div>
          <div class="article-actions">
            <button type="button" class="secondary-button article-load-btn" data-article-index="${index}">
              Load into editor
            </button>
            <a href="${url}" target="_blank" rel="noreferrer">Open source</a>
          </div>
        </article>
      `;
    })
    .join("");

  articleList.querySelectorAll(".article-load-btn").forEach((button) => {
    button.addEventListener("click", () => {
      const article = articles[Number(button.dataset.articleIndex)];
      articleSourceUrlInput.value = (article.url || "").trim();
      setArticleBody(article.article_text || "");
      formStatus.textContent = `Loaded "${article.title}". Use Fetch full text for the full story when the site allows it.`;
      if (articleBodyFull.length > PREVIEW_THRESHOLD && isArticleEditorHidden()) {
        instructionsInput.focus();
      } else {
        articleTextInput.focus();
      }
    });
  });
};

const runNewsSearch = async () => {
  const query = newsQueryInput.value.trim();
  if (query.length < 2) {
    newsStatus.textContent = "Enter at least 2 characters to search.";
    newsQueryInput.focus();
    return;
  }

  newsSearchButton.disabled = true;
  newsStatus.textContent = "Fetching recent articles...";

  try {
    const response = await fetch(`/api/news?q=${encodeURIComponent(query)}`);
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.detail || "Unable to fetch articles.");
    }

    renderArticles(query, data.articles || []);
    newsStatus.textContent = `Loaded ${data.articles.length} article${data.articles.length === 1 ? "" : "s"} related to "${query}".`;
  } catch (error) {
    articleList.innerHTML = '<p class="empty-state">Unable to load articles right now.</p>';
    articleListLabel.textContent = "Available articles";
    articleListCopy.textContent = "Use the search field in the editor to load matching articles from NewsAPI.";
    newsStatus.textContent = error.message;
  } finally {
    newsSearchButton.disabled = false;
  }
};

newsSearchButton.addEventListener("click", () => {
  void runNewsSearch();
});

newsQueryInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    void runNewsSearch();
  }
});

articleTextInput.addEventListener("input", () => {
  if (!isArticleEditorHidden()) {
    articleBodyFull = articleTextInput.value;
  }
  updateArticleCharCount();
});

articleToggleExpandBtn.addEventListener("click", () => {
  syncArticleBodyFromVisibleEditor();
  if (articleBodyFull.length <= PREVIEW_THRESHOLD) return;

  if (isArticleEditorHidden()) {
    articleTextInput.value = articleBodyFull;
    articleTextInput.classList.remove("is-hidden");
    articlePreviewPanel.classList.add("is-hidden");
    articleToggleExpandBtn.textContent = "Show preview only";
    articleTextInput.focus();
  } else {
    articleBodyFull = articleTextInput.value;
    articleTextInput.classList.add("is-hidden");
    articlePreviewPanel.classList.remove("is-hidden");
    const previewSlice = articleBodyFull.slice(0, PREVIEW_THRESHOLD);
    articlePreview.textContent = `${previewSlice.trimEnd()}…`;
    articlePreviewMeta.textContent = `Full article: ${articleBodyFull.length.toLocaleString()} characters. Only the preview above is shown; the complete text is still sent when you summarize.`;
    articleToggleExpandBtn.textContent = "Show full article";
  }
  updateArticleCharCount();
});

updateArticleCharCount();

form.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    if (submitButton.disabled) return;
    form.requestSubmit();
  }
});

const formatDetail = (detail) => {
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    return detail.map((d) => (typeof d === "object" && d.msg ? d.msg : String(d))).join("; ");
  }
  return "Request failed.";
};

const runScrape = async () => {
  const url = articleSourceUrlInput.value.trim();
  if (!url) {
    formStatus.textContent = "Enter an article URL to scrape (or load a result to fill it).";
    articleSourceUrlInput.focus();
    return null;
  }

  setScrapeButtonsDisabled(true);
  formStatus.textContent = "Fetching and extracting article text…";

  try {
    const response = await fetch("/api/scrape", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
    });
    const data = await response.json();

    if (!response.ok) {
      throw new Error(formatDetail(data.detail));
    }

    const text = String(data.text || "").trim();
    const truncated = data.truncated ? " Text was truncated for length." : "";
    setArticleBody(text);
    formStatus.textContent = `Loaded full text from the page.${truncated}`;
    if (articleBodyFull.length > PREVIEW_THRESHOLD && isArticleEditorHidden()) {
      instructionsInput.focus();
    } else {
      articleTextInput.focus();
    }
    return text;
  } catch (error) {
    formStatus.textContent = error.message;
    return null;
  } finally {
    setScrapeButtonsDisabled(false);
  }
};

const runSummarize = async (articleText) => {
  const trimmed = articleText.trim();
  if (trimmed.length < MIN_SUMMARIZE_CHARS) {
    formStatus.textContent = `Need at least ${MIN_SUMMARIZE_CHARS} characters in the full article to summarize.`;
    if (isArticleEditorHidden()) {
      articleToggleExpandBtn.focus();
    } else {
      articleTextInput.focus();
    }
    return false;
  }

  const instructions = instructionsInput.value.trim();

  submitButton.disabled = true;
  setScrapeButtonsDisabled(true);
  formStatus.textContent = "Summarizing with Groq…";

  try {
    const response = await fetch("/api/summarize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        article_text: trimmed,
        instructions,
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(formatDetail(data.detail));
    }

    headlineEl.textContent = data.headline || "No headline returned";
    summaryEl.textContent = data.summary || "No summary returned";
    angleEl.textContent = data.angle || "No angle returned";
    modelEl.textContent = data.model || "Unknown model";
    formStatus.textContent = "Summary ready.";
    return true;
  } catch (error) {
    formStatus.textContent = error.message;
    return false;
  } finally {
    submitButton.disabled = false;
    setScrapeButtonsDisabled(false);
  }
};

scrapeFullButton.addEventListener("click", () => {
  void runScrape();
});

scrapeSummarizeButton.addEventListener("click", async () => {
  const text = await runScrape();
  if (!text) return;
  if (text.length < MIN_SUMMARIZE_CHARS) {
    formStatus.textContent = `Fetched text is shorter than ${MIN_SUMMARIZE_CHARS} characters. Try another URL or paste more text.`;
    return;
  }
  await runSummarize(getArticleTextForSubmit());
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  await runSummarize(getArticleTextForSubmit());
});
