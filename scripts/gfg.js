
/* LeetHub v2 - Modern GeeksforGeeks Integration */

(() => {
  'use strict';

  if (window.__LEETHUB_GFG_INITIALIZED__) return;
  window.__LEETHUB_GFG_INITIALIZED__ = true;

  const LOG = '[LeetHub GFG]';
  const GFG_FOLDER = 'GeeksForGeeks';
  const SUCCESS_TEXT = 'Problem Solved Successfully';

  const LANGUAGES = {
    Python3: 'py',
    Python: 'py',
    'C++': 'cpp',
    Java: 'java',
    Javascript: 'js',
    JavaScript: 'js',
    C: 'c',
  };

  const state = {
    submitPending: false,
    uploadInProgress: false,
    lastUploaded: '',
    observer: null,
  };

  const log = (...args) => console.log(LOG, ...args);
  const warn = (...args) => console.warn(LOG, ...args);

  function encodeBase64(value) {
    const bytes = new TextEncoder().encode(value);
    let binary = '';

    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }

    return btoa(binary);
  }

  function slugify(value) {
    return value
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .toLowerCase();
  }

  function getProblemSlug() {
    const match = location.pathname.match(/\/problems\/([^/]+)/i);

    if (match) return match[1];

    return slugify(findTitle());
  }

  function findTitle() {
    const selectors = [
      'h1',
      'h2',
      '[class*="problems_header_content__title"] h3',
      '[class*="problem_heading"]',
      '[class*="ProblemHeader"] h1',
    ];

    for (const selector of selectors) {
      const element = document.querySelector(selector);
      const value = element?.innerText?.trim();

      if (value && value.length > 2) {
        return value.replace(/\s+/g, ' ');
      }
    }

    return '';
  }

  function findDifficulty() {
    const text = document.body.innerText;

    const match = text.match(
      /Difficulty\s*:\s*(Easy|Medium|Hard|Basic|School)/i
    );

    if (!match) return 'Unknown';

    const value = match[1].toLowerCase();

    if (value === 'basic' || value === 'school') return 'Easy';

    return value.charAt(0).toUpperCase() + value.slice(1);
  }

  function findLanguage() {
    const selectors = [
      'button[class*="language"]',
      '[class*="language-selector"]',
      '[class*="languageDropdown"]',
      '[class*="dropdown"] button',
      'select',
    ];

    for (const selector of selectors) {
      const elements = document.querySelectorAll(selector);

      for (const element of elements) {
        const value = (
          element.value ||
          element.innerText ||
          element.textContent ||
          ''
        ).trim();

        if (LANGUAGES[value]) return value;
      }
    }

    const text = document.body.innerText;

    for (const language of Object.keys(LANGUAGES)) {
      if (new RegExp(`\\b${language.replace('+', '\\+')}\\b`).test(text)) {
        return language;
      }
    }

    return null;
  }

  function getCode() {
    /*
     * Strategy 1: Read editor text from visible editor DOM.
     * This works for editors which render their source as text.
     */

    const selectors = [
      '.monaco-editor .view-lines',
      '.monaco-editor .view-line',
      '.ace_text-layer',
      '.CodeMirror-code',
      '.cm-content',
      '[class*="editor"] textarea',
      'textarea',
    ];

    for (const selector of selectors) {
      const elements = document.querySelectorAll(selector);

      for (const element of elements) {
        let value = '';

        if (element instanceof HTMLTextAreaElement) {
          value = element.value;
        } else {
          value = element.innerText || element.textContent || '';
        }

        value = value.trimEnd();

        if (
          value &&
          value.length > 10 &&
          !value.includes('Search...')
        ) {
          return value;
        }
      }
    }

    /*
     * Strategy 2: Try editor APIs available in the page context.
     * Content scripts may run in an isolated JavaScript world,
     * so these APIs are not guaranteed to be accessible.
     */

    try {
      if (window.ace?.edit) {
        const editor = document.querySelector('#ace-editor');

        if (editor) {
          return window.ace.edit(editor).getValue();
        }
      }

      if (window.monaco?.editor?.getModels) {
        const models = window.monaco.editor.getModels();

        if (models.length) {
          return models[0].getValue();
        }
      }
    } catch (error) {
      warn('Editor API access failed:', error);
    }

    return '';
  }

  function getProblemStatement() {
    const selectors = [
      '[class*="problems_problem_content"]',
      '[class*="problem_description"]',
      '[class*="problemStatement"]',
      '[class*="problem_content"]',
      'article',
    ];

    for (const selector of selectors) {
      const element = document.querySelector(selector);

      if (element?.innerText?.trim()) {
        return element.innerText.trim();
      }
    }

    return 'Problem statement could not be extracted.';
  }

  function getExtension(language) {
    return LANGUAGES[language];
  }

  async function getStorage(keys) {
    return new Promise((resolve, reject) => {
      chrome.storage.local.get(keys, result => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else {
          resolve(result);
        }
      });
    });
  }

  async function getGitHubFile(token, repository, path) {
    const url =
      `https://api.github.com/repos/${repository}/contents/` +
      path.split('/').map(encodeURIComponent).join('/');

    const response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
    });

    if (response.status === 404) return null;

    if (!response.ok) {
      throw new Error(`GitHub GET failed: ${response.status}`);
    }

    return response.json();
  }

  async function uploadFile(
    token,
    repository,
    path,
    content,
    message
  ) {
    const url =
      `https://api.github.com/repos/${repository}/contents/` +
      path.split('/').map(encodeURIComponent).join('/');

    const makeRequest = sha => fetch(url, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      body: JSON.stringify({
        message,
        content: encodeBase64(content),
        ...(sha ? { sha } : {}),
      }),
    });

    let existing = await getGitHubFile(token, repository, path);
    let response = await makeRequest(existing?.sha);

    if (response.status === 409 || response.status === 422) {
      existing = await getGitHubFile(token, repository, path);
      response = await makeRequest(existing?.sha);
    }

    if (!response.ok) {
      const details = await response.text();
      throw new Error(
        `GitHub upload failed (${response.status}): ${details}`
      );
    }

    const result = await response.json();

    log('Uploaded:', path);

    return result;
  }

  async function uploadSolution() {
    if (state.uploadInProgress) return;

    state.uploadInProgress = true;

    try {
      const title = findTitle();
      const difficulty = findDifficulty();
      const language = findLanguage();
      const extension = getExtension(language);
      const slug = getProblemSlug();
      const code = getCode();
      const statement = getProblemStatement();

      if (!title || !slug) {
        throw new Error('Could not identify the GFG problem.');
      }

      if (!language || !extension) {
        throw new Error('Could not identify the programming language.');
      }

      if (!code || code.trim().length < 5) {
        throw new Error(
          'Could not extract editor code. No file was uploaded.'
        );
      }

      const fingerprint = `${slug}:${language}:${code}`;

      if (fingerprint === state.lastUploaded) {
        log('Duplicate submission ignored.');
        return;
      }

      const storage = await getStorage([
        'leethub_token',
        'leethub_hook',
        'mode_type',
      ]);

      const token = storage.leethub_token;
      const repository = storage.leethub_hook;

      if (!token) {
        throw new Error('LeetHub GitHub token not found. Authorize first.');
      }

      if (storage.mode_type !== 'commit') {
        throw new Error('LeetHub is not configured for GitHub commits.');
      }

      if (!repository) {
        throw new Error('No GitHub repository configured in LeetHub.');
      }

      const folder = `${GFG_FOLDER}/${slug}`;
      const codeFilename = `${slug}.${extension}`;

      const readme = [
        `# ${title}`,
        '',
        `**Platform:** GeeksforGeeks`,
        `**Difficulty:** ${difficulty}`,
        `**Language:** ${language}`,
        `**Problem:** https://www.geeksforgeeks.org/problems/${slug}/1`,
        '',
        '## Problem Statement',
        '',
        statement,
        '',
      ].join('\n');

      await uploadFile(
        token,
        repository,
        `${folder}/README.md`,
        readme,
        `Create GFG README - ${title}`
      );

      await uploadFile(
        token,
        repository,
        `${folder}/${codeFilename}`,
        code,
        `Add GFG solution - ${title}`
      );

      state.lastUploaded = fingerprint;

      log('Successfully synced GFG solution to GitHub:', title);

    } catch (error) {
      warn('Upload failed:', error);
    } finally {
      state.uploadInProgress = false;
    }
  }

  function isGfgProblemPage() {
    return (
      location.hostname === 'www.geeksforgeeks.org' &&
      location.pathname.startsWith('/problems/')
    ) || (
      location.hostname === 'practice.geeksforgeeks.org' &&
      location.pathname.includes('/problems/')
    );
  }

  function isSubmitButton(element) {
    if (!(element instanceof Element)) return false;

    const button = element.closest('button, input[type="submit"]');

    if (!button) return false;

    const text = (
      button.innerText ||
      button.value ||
      button.getAttribute('aria-label') ||
      ''
    ).trim();

    return /^submit$/i.test(text);
  }

  function checkSubmissionResult() {
    if (!state.submitPending) return;

    const pageText = document.body.innerText || '';

    if (pageText.includes(SUCCESS_TEXT)) {
      state.submitPending = false;
      log('Accepted submission detected.');

      /*
       * Wait briefly for the result panel and editor to settle.
       */
      setTimeout(uploadSolution, 1500);
    }

    if (
      pageText.includes('Compilation Error') ||
      pageText.includes('Wrong Answer') ||
      pageText.includes('Runtime Error')
    ) {
      state.submitPending = false;
      log('Submission was not accepted. No upload performed.');
    }
  }

  function initialize() {
    if (!isGfgProblemPage()) return;

    log('Modern GFG problem page detected:', location.href);

    document.addEventListener(
      'click',
      event => {
        if (!isSubmitButton(event.target)) return;

        log('Submit button clicked.');
        state.submitPending = true;

        /*
         * Give GFG time to clear any previous result before
         * checking the result of the new submission.
         */
        setTimeout(checkSubmissionResult, 500);
      },
      true
    );

    state.observer = new MutationObserver(() => {
      checkSubmissionResult();
    });

    state.observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });

    log('GFG submission monitor initialized.');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initialize, {
      once: true,
    });
  } else {
    initialize();
  }
})();
