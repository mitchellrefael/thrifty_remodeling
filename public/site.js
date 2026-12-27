// Mounts the assistant inside the existing page. Load it with:
//   <script type="module" src="site.js"></script>
// The page needs the mount markup from assistant-section.html.
//
// Thrifty keeps its state in React and in the server's same-origin REST APIs, so
// reviewDetails() reads the page's own read-only operations (/api/orders,
// /api/items) instead of importing a page module.

/**
 * Boots the browser runtime in the page's assistant section.
 *
 * It points the runtime at this folder, so the manifest, network and actions load from
 * the same place as the page. Before each irreversible action, it shows its own
 * confirmation dialog, written for the visitor.
 */
export class AssistantMount {
  /**
   * The first chat message once the visitor has a key: what the assistant can do here.
   */
  static GREETING =
    "I can search verified listings, check authenticity certificates, explain escrow, evaluate offers, and — with your confirmation — lock escrow balance, release funds, or publish a listing.";

  /**
   * The confirmation dialog's words for each irreversible action. Name each button after
   * what it does, so that "Cancel" never has two meanings.
   */
  static DIALOGS = {
    lock_escrow_balance: {
      title: "Lock this escrow balance?",
      sentence:
        "We will hold this amount from your escrow balance in the neutral vault until you release it.",
      confirm: "Lock the balance",
      decline: "Don't lock",
    },
    release_escrow_funds: {
      title: "Release escrow funds to the seller?",
      sentence:
        "We will release the vaulted funds for this order to the seller and close the inspection window.",
      confirm: "Release the funds",
      decline: "Don't release",
    },
    publish_verified_listing: {
      title: "Publish this listing?",
      sentence: "We will publish this listing to the live marketplace with a VeriCheck report.",
      confirm: "Publish the listing",
      decline: "Don't publish",
    },
  };

  /**
   * Boot the runtime and report the result in the status line.
   *
   * :return: The runtime engine, or null when boot failed.
   */
  static waitForMount(selector, timeoutMs = 5000) {
    const existing = document.querySelector(selector);
    if (existing) {
      return Promise.resolve(existing);
    }
    return new Promise((resolve) => {
      const observer = new MutationObserver(() => {
        const el = document.querySelector(selector);
        if (el) {
          observer.disconnect();
          resolve(el);
        }
      });
      observer.observe(document.documentElement, { childList: true, subtree: true });
      setTimeout(() => {
        observer.disconnect();
        resolve(document.querySelector(selector));
      }, timeoutMs);
    });
  }

  static setStatus(text) {
    const el = document.querySelector("#assistant-status");
    if (el) {
      el.textContent = text;
    }
  }

  static async start() {
    if (AssistantMount.engine) {
      return AssistantMount.engine;
    }
    if (AssistantMount._starting) {
      return AssistantMount._starting;
    }
    AssistantMount._starting = (async () => {
      const siteBase = new URL("./", import.meta.url).href;
      try {
        const mount = await AssistantMount.waitForMount("#agent-app");
        if (!mount) {
          AssistantMount.setStatus("The assistant could not load. You can still use the page directly.");
          return null;
        }
        // Load the runtime here, so a missing or broken runtime is reported too.
        const { boot } = await import("./runtime/index.js");
        const booted = await boot("#agent-app", {
          originUrl: siteBase,
          sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", siteBase).href,
        });
        AssistantMount.engine = booted.engine;
        AssistantMount.defaultReview = booted.engine.onActionConfirm;
        booted.engine.onActionConfirm = AssistantMount.review;
        AssistantMount.defaultConsent = booted.engine.onConsent;
        booted.engine.onConsent = AssistantMount.consent;
        const needsKey = AssistantMount.needsKey(booted.engine);
        AssistantMount.setStatus(
          needsKey
            ? "Assistant needs your AI provider key. Add it in AI model settings below."
            : "Assistant connected to this page."
        );
        if (!needsKey) {
          AssistantMount.greet();
        }
        return booted.engine;
      } catch (error) {
        // The page must keep working without the assistant.
        AssistantMount.setStatus("The assistant could not load. You can still use the page directly.");
        console.error("Assistant startup failed", error);
        return null;
      } finally {
        AssistantMount._starting = null;
      }
    })();
    return AssistantMount._starting;
  }

  /**
   * Tell whether the chat needs the visitor's key before it can answer. This is the same
   * test as the runtime's "API key required" badge in runtime/ui.js.
   *
   * :param engine: The runtime's engine.
   * :return: True when the site uses a real model, does not pay for it, and has no key.
   */
  static needsKey(engine) {
    return !engine.mockLLM
      && !engine.publisherFundedLLM
      && (!engine.byokKey || engine.byokKey === "demo");
  }

  /**
   * Replace the runtime's general first chat message with GREETING. "New chat" keeps the
   * first message, so the greeting stays for the whole visit.
   */
  static greet() {
    const first = document.querySelector("#ns-msgs .ns-msg.bot");
    if (first) {
      first.textContent = AssistantMount.GREETING;
    }
  }

  /**
   * Ask the visitor to confirm actions before they run. One of this page's actions listed
   * in DIALOGS gets this page's dialog. Anything else, such as a partner site's action,
   * gets the runtime's own dialog.
   *
   * :param items: The actions waiting for confirmation, each with action, origin, effect
   *   and arguments.
   * :return: True when the visitor confirms.
   * :raises Error: The site's reason, when its own check refuses the action, or when a
   *   chat form bundles one of this page's DIALOGS actions with other actions.
   */
  static async review(items) {
    let confirmed = false;
    const pageOrigin = new URL(document.URL).origin;
    // This page's dialog shows one action with its details and runs the site's own check.
    // A chat form that bundles such an action with others would skip both, so nothing
    // runs.
    if (items.length > 1) {
      for (const item of items) {
        if (item.origin === pageOrigin && Object.hasOwn(AssistantMount.DIALOGS, item.action)) {
          throw new Error(`Nothing ran. "${AssistantMount.DIALOGS[item.action].confirm}" needs its own confirmation, so ask the assistant to do that on its own.`);
        }
      }
    }
    // A partner's action can have the same name as one of this page's. It gets the
    // runtime's dialog, which names the partner's origin, and this page's check never runs.
    const own = items.length === 1 && items[0].origin === pageOrigin;
    if (own && Object.hasOwn(AssistantMount.DIALOGS, items[0].action)) {
      const content = AssistantMount.dialogContent(items[0]);
      if (content.refusal) {
        // A dialog would offer a button that cannot work. The runtime runs nothing
        // and gives the agent this reason as an "Error from tool" message.
        throw new Error(content.refusal);
      }
      confirmed = await new Promise(AssistantMount.openDialog.bind(null, content));
    } else {
      confirmed = await AssistantMount.defaultReview(items);
    }
    AssistantMount.keepFocusInChat();
    return confirmed;
  }

  /**
   * Ask the visitor, with the runtime's consent card, whether to contact a partner site.
   * Focus the card while it waits, then put focus back in the chat.
   *
   * :param info: What the card shows, such as the partner's label and host and the request.
   * :return: The card's answer, unchanged: "allow", "always" or "decline". The runtime
   *   declines the call when this returns anything else.
   */
  static async consent(info) {
    // defaultConsent() adds the card at once. The card has no role, and the stylesheet
    // hides the status line while it waits, so name the card and focus its title.
    const answer = AssistantMount.defaultConsent(info);
    AssistantMount.focusConsentCard();
    const decision = await answer;
    // Answering the card removes its buttons, so focus may fall to the page body.
    AssistantMount.keepFocusInChat();
    return decision;
  }

  /**
   * Name the newest consent card after its title, for screen readers. Move focus to that
   * title when focus is in the chat or on the page body, not from the page's own form.
   */
  static focusConsentCard() {
    const cards = document.querySelectorAll("#ns-msgs .ns-consent");
    const card = cards[cards.length - 1];
    const title = card ? card.querySelector(".ns-consent-title") : null;
    if (!title) {
      return;
    }
    card.setAttribute("role", "group");
    card.setAttribute("aria-label", title.textContent);
    // A visitor typing in the page's own form keeps focus, and their keystrokes.
    const active = document.activeElement;
    if (active && active !== document.body && !active.closest("#agent-app")) {
      return;
    }
    // tabIndex -1 lets the title take focus. Enter cannot activate a title, so a stray
    // Enter answers nothing.
    title.tabIndex = -1;
    title.focus();
  }

  /**
   * Work out what the dialog says for one action: its words from DIALOGS, the readable
   * details and the exact call. This is plain data, so tests can check it.
   *
   * :param item: An action waiting for confirmation, with action, origin, effect and
   *   arguments.
   * :return: The title, sentence, button labels, details, exact call text and the
   *   site's refusal, if any.
   */
  static dialogContent(item) {
    let details = {};
    try {
      details = AssistantMount.reviewDetails(item.action, item.arguments) || {};
    } catch (error) {
      // The dialog then opens the exact call, and the visitor decides.
      console.error("Could not add details to the confirmation dialog", error);
    }
    return {
      ...AssistantMount.DIALOGS[item.action],
      details: details,
      refusal: details.refusal,
      exact: `${item.action} on ${item.origin} (${item.effect})\n${JSON.stringify(item.arguments, null, 2)}`,
    };
  }

  /**
   * Give the readable details of one irreversible action, from the page's own read-only
   * operations (/api/orders, /api/items), so no rule is copied here. When the
   * operation's own check refuses the call, return {refusal: reason}, and review()
   * opens no dialog.
   *
   * :param action: The action name.
   * :param args: The action's arguments.
   * :return: Details by label, {refusal: reason}, or {} when the action has none.
   */
  static async reviewDetails(action, args) {
    if (action === "lock_escrow_balance") {
      const state = await AssistantMount.readEscrowState();
      if (!state) {
        return {};
      }
      const amount = Number(args && args.amount);
      if (state.balance !== null && amount > state.balance) {
        return {
          refusal: `The lock amount ($${amount.toLocaleString()}) exceeds the available escrow balance ($${state.balance.toLocaleString()}).`,
        };
      }
      const listing = args && args.productId
        ? await AssistantMount.readListing(args.productId)
        : null;
      const details = {
        "Amount": `$${amount.toLocaleString()}`,
        "Escrow balance before lock": `$${state.balance.toLocaleString()}`,
        "Buyer fee": "$0",
      };
      if (listing) {
        details["Listing"] = listing;
      }
      return details;
    }
    if (action === "release_escrow_funds") {
      const state = await AssistantMount.readEscrowState();
      if (!state) {
        return {};
      }
      const order = state.orders.find((o) => o.id === args.orderId);
      if (!order) {
        return {
          refusal: `No order with id ${args.orderId} appears in My Orders. Read the orders again and use the current order id.`,
        };
      }
      if (order.status === "COMPLETED" || order.status === "REFUNDED") {
        return {
          refusal: `Order ${order.id} is already ${order.status}; funds cannot be released twice.`,
        };
      }
      return {
        "Order": order.id,
        "Product": order.productTitle,
        "Amount to release": `$${Number(order.totalAmount).toLocaleString()}`,
        "Status before release": order.status,
        "Buyer fee": "$0",
      };
    }
    if (action === "publish_verified_listing") {
      const details = {
        "Title": args.title,
        "Brand": args.brand,
        "Asking price": `$${Number(args.price).toLocaleString()}`,
      };
      if (args.category) {
        details["Category"] = args.category;
      }
      if (args.condition) {
        details["Condition"] = args.condition;
      }
      return details;
    }
    return {};
  }

  /**
   * Read the visitor's orders and escrow balance through the page's own read endpoint.
   *
   * :return: {balance, orders} or null when the read failed.
   */
  static async readEscrowState() {
    try {
      const response = await fetch("/api/orders", { credentials: "same-origin" });
      if (!response.ok) {
        return null;
      }
      const data = await response.json();
      return {
        balance: typeof data.escrowBalance === "number" ? data.escrowBalance : null,
        orders: Array.isArray(data.orders) ? data.orders : [],
      };
    } catch {
      return null;
    }
  }

  /**
   * Read one listing's title through the page's own read endpoint.
   *
   * :param itemId: The listing id.
   * :return: The listing title, or null when it is unknown.
   */
  static async readListing(itemId) {
    try {
      const response = await fetch(`/api/items/${encodeURIComponent(itemId)}`, {
        credentials: "same-origin",
      });
      if (!response.ok) {
        return null;
      }
      const data = await response.json();
      return data.item ? data.item.title : null;
    } catch {
      return null;
    }
  }

  /**
   * Open the confirmation dialog: a question, a plain sentence, the readable details,
   * the exact call under "Technical details", and two buttons.
   *
   * :param content: What the dialog says, from dialogContent().
   * :param resolve: Receives true when the visitor confirms, and false otherwise.
   */
  static openDialog(content, resolve) {
    const dialog = document.createElement("dialog");
    dialog.className = "assistant-review";
    dialog.setAttribute("aria-labelledby", "assistant-review-title");
    const heading = document.createElement("h2");
    heading.id = "assistant-review-title";
    heading.textContent = content.title;
    // Start on the heading, which Enter cannot activate, so a stray Enter confirms nothing.
    heading.tabIndex = -1;
    heading.autofocus = true;
    const sentence = document.createElement("p");
    sentence.textContent = content.sentence;
    dialog.append(heading, sentence);
    const exact = document.createElement("details");
    const exactLabel = document.createElement("summary");
    exactLabel.textContent = "Technical details";
    const exactText = document.createElement("pre");
    exactText.textContent = content.exact;
    exact.append(exactLabel, exactText);
    const entries = Object.entries(content.details);
    if (entries.length) {
      const list = document.createElement("dl");
      for (const [label, value] of entries) {
        const term = document.createElement("dt");
        term.textContent = label;
        const description = document.createElement("dd");
        description.textContent = String(value);
        list.append(term, description);
      }
      dialog.append(list);
    } else {
      // Without readable details, open the exact call, so the visitor still sees it.
      exact.open = true;
    }
    const confirmButton = document.createElement("button");
    confirmButton.textContent = content.confirm;
    confirmButton.addEventListener("click", dialog.close.bind(dialog, "confirm"));
    const declineButton = document.createElement("button");
    declineButton.className = "assistant-decline";
    declineButton.textContent = content.decline;
    declineButton.addEventListener("click", dialog.close.bind(dialog, "decline"));
    // Escape also closes the dialog, without "confirm".
    dialog.addEventListener("close", AssistantMount.finishDialog.bind(null, dialog, resolve));
    dialog.append(exact, confirmButton, declineButton);
    document.body.append(dialog);
    dialog.showModal();
  }

  /**
   * Remove the closed dialog and report the visitor's choice.
   *
   * :param dialog: The dialog that just closed.
   * :param resolve: Receives true when the visitor pressed the confirm button.
   */
  static finishDialog(dialog, resolve) {
    dialog.remove();
    resolve(dialog.returnValue === "confirm");
  }

  /**
   * Put focus back in the chat input when a dialog or the consent card left it on the
   * page body. A chat form disables its controls when it is sent, so focus can fall to
   * the body, and the next Tab would start at the top of the page.
   */
  static keepFocusInChat() {
    if (document.activeElement === document.body || document.activeElement === null) {
      document.querySelector("#ns-input")?.focus();
    }
  }
}

// Boot only in a browser. Node tests import this file to check the dialog's words.
if (typeof window !== "undefined") {
  await AssistantMount.start();
}
