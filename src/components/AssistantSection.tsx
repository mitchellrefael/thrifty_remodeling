import React from 'react';

/**
 * Official Open Agentic Web assistant mount, from the agentify-website template
 * assistant-section.html. Keeps the template ids and data-ns-slot elements:
 * site.js boots the runtime into #agent-app, reports into #assistant-status,
 * and the runtime fills the slots. The marketplace keeps working if the
 * assistant fails to boot — site.js only replaces the status text.
 */
export function AssistantSection() {
  return (
    <section id="assistant" className="assistant" aria-labelledby="assistant-heading">
      <h2 id="assistant-heading" className="text-2xl font-extrabold text-zinc-900 dark:text-white">Ask Thrifty</h2>
      <p className="text-sm sm:text-base text-zinc-600 dark:text-zinc-300 mt-2 max-w-2xl leading-relaxed">
        Ask about listings, escrow, or getting started as a seller. To chat with the AI, add your own provider key in ⚙ AI model settings.
      </p>
      <p className="assistant-note text-xs text-zinc-500 dark:text-zinc-400 mt-2">
        Chat uses the provider and key you choose. Listings and balances on this page are demo data.
      </p>
      <p id="assistant-status" role="status" className="text-xs text-emerald-700 dark:text-emerald-400 mt-2">
        Connecting the assistant… If this message stays, the assistant could not load. You can still use the page directly.
      </p>
      <div id="agent-app">
        <div data-ns-slot="header"></div>
        <div className="assistant-panels">
          <div data-ns-slot="chat"></div>
          <div data-ns-slot="agents"></div>
        </div>
        <div data-ns-slot="settings"></div>
      </div>
    </section>
  );
}
