
"use strict";

/*
 * SKILLCIRCLE ASSISTANT
 * Backend-connected chatbot with offline fallback.
 *
 * Features:
 * - Connects to Google Apps Script backend
 * - Retrieves live professional and website information
 * - Answers questions using backend FAQs
 * - Provides navigation shortcuts
 * - Supports offline fallback responses
 */

(() => {
  const $ = (s, r = document) => r.querySelector(s);

  const btn = $("#chatbotBtn");
  if (!btn) return;

  // Backend URL
  const API_URL =
    (typeof window.SKILLCIRCLE_CONFIG !== "undefined" &&
      window.SKILLCIRCLE_CONFIG.GOOGLE_SCRIPT_URL) ||
    (typeof window.SHEET_API_URL !== "undefined"
      ? window.SHEET_API_URL
      : "") ||
    "YOUR_GOOGLE_APPS_SCRIPT_WEB_APP_URL";

  const panel = document.createElement("section");

  panel.className = "bot";
  panel.id = "botPanel";
  panel.hidden = true;

  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "SkillCircle assistant");

  panel.innerHTML = `
    <header class="bot-head">
      <div>
        <b>SkillCircle Assistant</b>
        <small>Connected to SkillCircle information</small>
      </div>

      <button
        class="icon-btn"
        type="button"
        id="botClose"
        aria-label="Close chat"
      >×</button>
    </header>

    <div
      class="bot-log"
      id="botLog"
      aria-live="polite"
    ></div>

    <div
      class="bot-chips"
      id="botChips"
    ></div>

    <form class="bot-form" id="botForm">
      <input
        id="botIn"
        maxlength="300"
        placeholder="Ask me anything about SkillCircle"
        autocomplete="off"
        aria-label="Your question"
      >

      <button
        class="btn primary sm"
        type="submit"
      >Send</button>
    </form>
  `;

  document.body.append(panel);

  const log = $("#botLog");
  const chips = $("#botChips");
  const input = $("#botIn");

  let busy = false;

  // Suggested questions
  const MAIN = [
    {
      label: "Find a professional",
      ask: "How do I find a professional?"
    },
    {
      label: "List my skill",
      ask: "How do I list my skill?"
    },
    {
      label: "Leave a review",
      ask: "How do I leave a review?"
    },
    {
      label: "Messaging",
      ask: "How does messaging work?"
    },
    {
      label: "Available skills",
      ask: "Which skills are available?"
    }
  ];

  // Display a chatbot message
  function say(message, who = "bot") {
    const d = document.createElement("div");

    d.className =
      "bm " + (who === "me" ? "me" : "from-bot");

    d.textContent = message;

    log.append(d);
    log.scrollTop = log.scrollHeight;

    return d;
  }

  // Display suggestion buttons
  function setChips(list) {
    chips.replaceChildren();

    (list || []).forEach(item => {
      const b = document.createElement("button");

      b.type = "button";
      b.className = "chip";
      b.textContent = item.label;

      b.addEventListener("click", () => {
        if (item.go) {
          goTo(item.go);
        } else if (item.fn) {
          item.fn();
        } else {
          ask(item.ask || item.label);
        }
      });

      chips.append(b);
    });
  }

  // Navigate to a website section
  function goTo(hash) {
    close();

    const el = $(hash);

    if (el) {
      el.hidden = false;

      el.scrollIntoView({
        behavior: "smooth"
      });

      history.replaceState(null, "", hash);
    }
  }

  // Open authentication modal
  function openAuthSafe(type) {
    close();

    if (typeof window.openAuth === "function") {
      window.openAuth(type);
    } else {
      goTo("#home");
    }
  }

  // Offline fallback answers
  function fallbackReply(question) {
    const q = question.toLowerCase();

    if (/\b(hi|hello|hey|namaste)\b/.test(q)) {
      return {
        answer:
          "Hello! I can help you find a professional, list a service, understand reviews, accounts and messaging.",
        chips: MAIN
      };
    }

    if (/\b(what is|about|purpose|skillcircle)\b/.test(q)) {
      return {
        answer:
          "SkillCircle is a neighbourhood skill exchange platform that helps people discover local service professionals and helps professionals list the services they offer.",
        chips: MAIN
      };
    }

    if (/\b(list|register|professional|offer|publish|service)\b/.test(q)) {
      return {
        answer:
          "Open List a Skill, complete your name, contact details, skill, service area, experience and description, capture a selfie, accept the consent statement and publish your listing. Use the same email when creating your Professional account.",
        chips: [
          {
            label: "Open List a Skill",
            go: "#list"
          },
          {
            label: "Create account",
            ask: "How do I create an account?"
          }
        ]
      };
    }

    if (/\b(selfie|photo|camera|identity|verification|verify)\b/.test(q)) {
      return {
        answer:
          "A selfie is required for professional registration. It is stored privately for verification and should not appear on public professional listings.",
        chips: [
          {
            label: "Open List a Skill",
            go: "#list"
          }
        ]
      };
    }

    if (/\b(review|rating|stars|feedback)\b/.test(q)) {
      return {
        answer:
          "Open Reviews, select the professional you hired, enter your email and a unique job reference, then add a rating and comment.",
        chips: [
          {
            label: "Open Reviews",
            go: "#reviews"
          }
        ]
      };
    }

    if (/\b(message|chat|contact|conversation|group)\b/.test(q)) {
      return {
        answer:
          "You need to log in to use messaging. Clients can start a private conversation from a professional listing. Professional group access is limited to the professional's own skill group.",
        chips: [
          {
            label: "Open Messages",
            go: "#messages"
          },
          {
            label: "Log in",
            fn: () => openAuthSafe("login")
          }
        ]
      };
    }

    if (/\b(log ?in|sign ?in|sign ?up|account|otp|code)\b/.test(q)) {
      return {
        answer:
          "SkillCircle uses email verification codes. Choose Log in or Sign up, enter your email and follow the code verification steps. Choose Client if you need services or Professional if you offer services.",
        chips: [
          {
            label: "Log in",
            fn: () => openAuthSafe("login")
          },
          {
            label: "Create account",
            fn: () => openAuthSafe("signup")
          }
        ]
      };
    }

    if (/\b(location|map|area|nearby|address)\b/.test(q)) {
      return {
        answer:
          "Professional listings show a service area and an approximate map location. The map should not reveal a professional's exact home address.",
        chips: [
          {
            label: "Open the map",
            go: "#mapSec"
          }
        ]
      };
    }

    return {
      answer:
        "I can help with finding professionals, available skills, listing a service, registration, selfie privacy, reviews, messaging, location and website features. Try a more specific question.",
      chips: MAIN
    };
  }

  // Ask the backend for an answer
  async function ask(raw) {
    const question = String(raw || "").trim();

    if (!question || busy) return;

    say(question, "me");

    input.value = "";
    chips.replaceChildren();

    busy = true;

    const loading = say(
      "Checking SkillCircle information..."
    );

    try {
      if (
        !API_URL ||
        API_URL === "YOUR_GOOGLE_APPS_SCRIPT_WEB_APP_URL"
      ) {
        throw new Error("Backend URL is not configured.");
      }

      const response = await fetch(API_URL, {
        method: "POST",

        headers: {
          "Content-Type": "text/plain;charset=utf-8"
        },

        body: JSON.stringify({
          action: "chatbotAsk",
          question: question
        })
      });

      if (!response.ok) {
        throw new Error("Backend unavailable.");
      }

      const result = await response.json();

      if (
        !result ||
        !result.ok ||
        !result.answer
      ) {
        throw new Error(
          result && result.error
            ? result.error
            : "No chatbot answer."
        );
      }

      loading.remove();

      say(result.answer);

      const chipsForResult = [];

      if (/find|professional|listing|skill/i.test(question)) {
        chipsForResult.push({
          label: "Open Discover",
          go: "#discover"
        });
      }

      if (/list|register|offer|professional/i.test(question)) {
        chipsForResult.push({
          label: "List a Skill",
          go: "#list"
        });
      }

      if (/review|rating/i.test(question)) {
        chipsForResult.push({
          label: "Open Reviews",
          go: "#reviews"
        });
      }

      if (/message|chat/i.test(question)) {
        chipsForResult.push({
          label: "Open Messages",
          go: "#messages"
        });
      }

      setChips(
        chipsForResult.length
          ? chipsForResult
          : MAIN
      );

    } catch (error) {
      loading.remove();

      const local = fallbackReply(question);

      say(local.answer);

      setChips(local.chips || MAIN);

    } finally {
      busy = false;
    }
  }

  // Open chatbot
  function open() {
    panel.hidden = false;

    btn.textContent = "× Close chat";

    btn.setAttribute(
      "aria-expanded",
      "true"
    );

    if (!log.children.length) {
      say(
        "Hi! I'm the SkillCircle assistant. Ask me about the website, services, listings, accounts, reviews or messaging."
      );

      setChips(MAIN);
    }

    input.focus();
  }

  // Close chatbot
  function close() {
    panel.hidden = true;

    btn.textContent = "✦ Chat with us";

    btn.setAttribute(
      "aria-expanded",
      "false"
    );
  }

  // Connect chatbot controls
  btn.setAttribute("aria-expanded", "false");

  btn.setAttribute(
    "aria-controls",
    "botPanel"
  );

  btn.removeAttribute("onclick");

  btn.addEventListener("click", () => {
    if (panel.hidden) {
      open();
    } else {
      close();
    }
  });

  $("#botClose").addEventListener(
    "click",
    close
  );

  $("#botForm").addEventListener(
    "submit",
    event => {
      event.preventDefault();
      ask(input.value);
    }
  );

  // Escape key closes the chatbot
  document.addEventListener("keydown", event => {
    if (
      event.key === "Escape" &&
      !panel.hidden
    ) {
      close();
    }
  });

})();
