import type { EventRecord, OrganizerSession } from "../types";

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function page(title: string, body: string, user?: OrganizerSession | null): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${escapeHtml(title)}</title>
    <link rel="stylesheet" href="/styles.css">
  </head>
  <body>
    <header class="topbar">
      <a class="brand" href="/">Shipmates</a>
      <nav class="nav-links">
        <a href="/about">About</a>
        ${user ? `<span class="user">${escapeHtml(user.organizerUsername)}</span>` : ""}
      </nav>
    </header>
    <main>${body}</main>
  </body>
</html>`;
}

export function aboutPage(user?: OrganizerSession | null): string {
  return page(
    "About Shipmates",
    `<section class="about-hero">
      <div class="about-copy">
        <p class="eyebrow">Why Shipmates exists</p>
        <h1>Finding a team should not be the hardest part of a hackathon.</h1>
        <p class="lede">Hackathons move fast. Track details can land on the day, people arrive with different goals, and the window for finding the right teammates can be short. Shipmates is a small tool for making that first team-forming step feel calmer, clearer, and more useful.</p>
      </div>
    </section>
    <section class="workspace about-story">
      <div class="about-grid">
        <div>
          <p class="eyebrow">The idea</p>
          <h2>More signal before the first conversation</h2>
        </div>
        <div class="story-copy">
          <p>I built Shipmates after spending a weekend around a large Berlin hackathon and seeing how daunting team formation can be when everyone is trying to understand tracks, ideas, skills, and availability at the same time.</p>
          <p>The product is intentionally simple: participants answer guided Discord questions, organizers publish matching rounds at the right moments, and matches explain why a group might work. It is not meant to replace human judgment. It is meant to give people a better starting point.</p>
        </div>
      </div>
      <div class="about-grid">
        <div>
          <p class="eyebrow">Who built it</p>
          <h2>Built by Alex Adamov</h2>
        </div>
        <div class="story-copy">
          <p>I am Alex Adamov, building as <a href="https://github.com/ysqander">ysqander</a> on GitHub and <a href="https://x.com/Ysqander">@Ysqander</a> on X. You can also find me on <a href="https://www.linkedin.com/in/alex-adamov">LinkedIn</a>. I work on AI-native tools and practical workflows, with public projects around coding agents, research assistants, interview coaching, and interactive technical demos.</p>
          <p>I also lead <a href="https://verthandi-ai.com">Verthandi AI</a>, where I build source-backed, reviewable AI workflows for M&amp;A, advisory, and investment teams. Before that, I spent twelve years inside private equity, strategy consulting, and corporate transformation.</p>
        </div>
      </div>
      <div class="about-actions">
        <a class="button primary" href="/">Set up Shipmates</a>
        <a class="button secondary" href="https://github.com/ysqander/shipmates">View the code</a>
      </div>
    </section>`,
    user
  );
}

export function homePage(user: OrganizerSession | null, events: EventRecord[], clientConfigured: boolean): string {
  const eventRows = events
    .map(
      (event) => `<a class="event-row" href="/events/${escapeHtml(event.eventId)}">
        <span><strong>${escapeHtml(event.eventName)}</strong><small>${escapeHtml(event.guildName)}</small></span>
        <span class="status">${event.signupOpen ? "Open" : "Closed"}</span>
      </a>`
    )
    .join("");
  return page(
    "Shipmates Organizer",
    `<section class="hero">
      <div class="hero-copy">
        <p class="eyebrow">Discord team formation</p>
        <h1>Shipmates</h1>
        <p class="lede">A calmer way for hackathon participants to find people they can actually build with.</p>
        ${
          user
            ? '<a class="button primary" href="/events/new">Create event</a>'
            : '<a class="button primary" href="/auth/discord">Continue with Discord</a>'
        }
        <p class="hero-note">Runs inside your Discord server. Matching results stay private until participants ask for them.</p>
        ${clientConfigured ? "" : '<p class="notice">Set DISCORD_CLIENT_ID before starting OAuth.</p>'}
      </div>
      <figure class="hero-art">
        <img src="/cover-web-ui.png" alt="Illustration of hackathon participants finding teammates">
      </figure>
    </section>
    <section class="workspace intro-strip">
      <span><strong>For organizers</strong><small>Set up the event and publish matching rounds.</small></span>
      <span><strong>For participants</strong><small>Sign up with guided Discord forms, no pasted bios.</small></span>
      <span><strong>For teams</strong><small>Get explainable suggestions for 3-5 person groups.</small></span>
    </section>
    <section class="workspace organizer-guide">
        <div class="guide-item">
          <span>1</span>
          <strong>Set up the event</strong>
          <p>Choose the Discord server, tracks, dates, and whether participant signup is open.</p>
        </div>
        <div class="guide-item">
          <span>2</span>
          <strong>Participants sign up in Discord</strong>
          <p>They use guided slash-command forms for skills, goals, availability, and teammate needs.</p>
        </div>
        <div class="guide-item">
          <span>3</span>
          <strong>Matches stay explainable</strong>
          <p>Recommendations show role fit, what each person adds, risks, and a concrete next step.</p>
        </div>
    </section>
    <section class="workspace faq">
      <div class="section-head">
        <span>
          <p class="eyebrow">Organizer notes</p>
          <h2>What Shipmates handles</h2>
        </span>
      </div>
      <div class="faq-grid">
        <div class="faq-item">
          <h3>Does this replace team formation?</h3>
          <p>No. It gives participants a practical shortlist so they can start better conversations faster.</p>
        </div>
        <div class="faq-item">
          <h3>What do participants see?</h3>
          <p>Private profile and match results inside Discord. Public ranking is intentionally avoided.</p>
        </div>
        <div class="faq-item">
          <h3>How are matches decided?</h3>
          <p>Shipmates favors complementary roles, shared event goals, compatible availability, and track overlap.</p>
        </div>
        <div class="faq-item">
          <h3>What should organizers configure?</h3>
          <p>Start with event name, server, dates, timezone, tracks, and signup status. The rest can stay simple.</p>
        </div>
      </div>
    </section>
    ${
      user && events.length > 0
        ? `<section class="workspace">
          <div class="section-head"><h2>Your events</h2><a class="button secondary" href="/events/new">New event</a></div>
          <div class="event-list">${eventRows}</div>
        </section>`
        : ""
    }`,
    user
  );
}

export function eventFormPage(user: OrganizerSession, csrfToken: string): string {
  const guildOptions = user.manageableGuilds
    .map((guild) => `<option value="${escapeHtml(guild.id)}">${escapeHtml(guild.name)}</option>`)
    .join("");
  return page(
    "Create event - Shipmates",
    `<section class="workspace narrow">
      <div class="section-head"><span><p class="eyebrow">Organizer setup</p><h1>Create event</h1></span></div>
      <form class="form" method="post" action="/events">
        <input type="hidden" name="csrf_token" value="${escapeHtml(csrfToken)}">
        <label>Event name<input name="event_name" required placeholder="Spring AI Hackathon"></label>
        <label>Discord server<select name="guild_id" required>${guildOptions}</select></label>
        <label>Event format
          <select name="event_format" required>
            <option value="online" selected>Online</option>
            <option value="hybrid">Hybrid</option>
            <option value="in_person">In person</option>
          </select>
        </label>
        <div class="grid-two">
          <label>Start date<input type="date" name="start_date"></label>
          <label>End date<input type="date" name="end_date"></label>
        </div>
        <div class="grid-two">
          <label>Timezone<input name="timezone" value="UTC"></label>
          <label>Matchmaking channel name<input name="matching_channel_name" value="matchmaking" placeholder="matchmaking"></label>
        </div>
        <label class="advanced">Discord channel ID<input name="matching_channel_id" placeholder="Optional, auto-filled after first use in the named channel"></label>
        <label>Tracks<input name="tracks" placeholder="voice_ai, developer_tools, healthcare"></label>
        <label class="check"><input type="checkbox" name="signup_open" checked> Signup is open</label>
        ${
          user.manageableGuilds.length === 0
            ? '<p class="notice">No manageable Discord servers were returned by OAuth. Use an account with Manage Server permission.</p>'
            : ""
        }
        <button class="button primary" type="submit" ${user.manageableGuilds.length === 0 ? "disabled" : ""}>Create event</button>
      </form>
    </section>`,
    user
  );
}

export function dashboardPage(user: OrganizerSession, event: EventRecord, participantCount: number, inviteUrl: string, csrfToken: string): string {
  return page(
    `${event.eventName} - Shipmates`,
    `<section class="workspace">
      <div class="section-head">
        <span><p class="eyebrow">${escapeHtml(event.guildName)}</p><h1>${escapeHtml(event.eventName)}</h1></span>
        <a class="button primary" href="${escapeHtml(inviteUrl)}">Install Discord app</a>
      </div>
      <div class="metrics">
        <div><small>Signup</small><strong>${event.signupOpen ? "Open" : "Closed"}</strong></div>
        <div><small>Participants</small><strong>${participantCount}</strong></div>
        <div><small>Format</small><strong>${escapeHtml(formatEventFormat(event.eventFormat))}</strong></div>
      </div>
      <div class="details">
        <h2>Matchmaking channel</h2>
        <p class="muted">Participants should use Shipmates commands in <code>#${escapeHtml(event.matchingChannelName)}</code>. The first command run in that channel connects the channel id automatically, or you can paste the id below.</p>
        <form class="form compact" method="post" action="/events/${escapeHtml(event.eventId)}/settings">
          <input type="hidden" name="csrf_token" value="${escapeHtml(csrfToken)}">
          <label>Channel name<input name="matching_channel_name" value="${escapeHtml(event.matchingChannelName)}" required></label>
          <label>Discord channel ID<input name="matching_channel_id" value="${escapeHtml(event.matchingChannelId)}" placeholder="Auto-filled after first use"></label>
          <label>Tracks<input name="tracks" value="${escapeHtml(event.tracks.join(", "))}" placeholder="voice_ai, developer_tools, healthcare"></label>
          <label class="check"><input type="checkbox" name="signup_open" ${event.signupOpen ? "checked" : ""}> Signup is open</label>
          <button class="button secondary" type="submit">Save settings</button>
        </form>
      </div>
      <div class="details">
        <h2>Event configuration</h2>
        <dl>
          <dt>Format</dt><dd>${escapeHtml(formatEventFormat(event.eventFormat))}</dd>
          <dt>Dates</dt><dd>${escapeHtml(event.startDate || "Not set")} - ${escapeHtml(event.endDate || "Not set")}</dd>
          <dt>Timezone</dt><dd>${escapeHtml(event.timezone)}</dd>
          <dt>Matchmaking channel</dt><dd>#${escapeHtml(event.matchingChannelName)} ${event.matchingChannelId ? `(<code>${escapeHtml(event.matchingChannelId)}</code>)` : "(not connected yet)"}</dd>
          <dt>Tracks</dt><dd>${escapeHtml(event.tracks.join(", ") || "No tracks configured")}</dd>
        </dl>
      </div>
      <div class="details">
        <h2>Setup checklist</h2>
        <ol class="setup-list">
          <li><span>1</span><p>Install the Discord app in <strong>${escapeHtml(event.guildName)}</strong>.</p></li>
          <li><span>2</span><p>Create <code>#${escapeHtml(event.matchingChannelName)}</code> in Discord, then run <code>/event_status</code> there to connect it.</p></li>
          <li><span>3</span><p>Share <code>/signup</code> in <code>#${escapeHtml(event.matchingChannelName)}</code> while signup is ${event.signupOpen ? "open" : "closed"}.</p></li>
          <li><span>4</span><p>Run <code>/matching_round publish</code>, then participants use <code>/matches</code> privately in the same channel.</p></li>
        </ol>
      </div>
    </section>`,
    user
  );
}

function formatEventFormat(value: EventRecord["eventFormat"]): string {
  if (value === "in_person") return "In person";
  if (value === "hybrid") return "Hybrid";
  return "Online";
}
