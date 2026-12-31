// @description Rewrites social-media embed-fixer links to their official domains and does nothing else
// @version 1.0.0
// @author averymeow
// @permissions gateway discord
// @platform android

(function () {
"use strict";

/*
 * Embed-fixer link rewriter factory.
 *
 * Turns links on public embed-fixer mirrors back into links on the real site,
 * so they display as the official domain and Android can hand taps to the
 * official app through normal App Links.
 * Pure functions only: no network, no Phoenix dependency, and no globals.
 */
function createEmbedFixerCore() {
  "use strict";

  /*
   * Curated from the public EmbedFixer catalog
   * (github.com/seriaati/embed-fixer/blob/main/embed_fixer/fixes.py) and
   * Sunbird's own fix-embeds presets. Hosts are case-insensitive; a leading
   * "www." is accepted automatically.
   */
  var SERVICE_GROUPS = [
    {
      name: "X / Twitter",
      target: "x.com",
      hosts: [
        "fxtwitter.com",
        "fixupx.com",
        "twittpr.com",
        "vxtwitter.com",
        "fixvx.com",
        "goyimx.com"
      ]
    },
    {
      name: "Instagram",
      target: "www.instagram.com",
      hosts: [
        "oginstagram.com",
        "fxinstagram.com",
        "ddinstagram.com",
        "eeinstagram.com",
        "kkinstagram.com",
        "vxinstagram.com",
        "zzinstagram.com",
        "67instagram.com",
        "fxig.seria.moe"
      ]
    },
    {
      name: "TikTok",
      target: "www.tiktok.com",
      hosts: [
        "vxtiktok.com",
        "tnktok.com",
        "tfxktok.com",
        "kktiktok.com",
        "dxtiktok.com",
        "fixtok.wuff.gay",
        "cocktiktok.com"
      ]
    }
  ];

  var LABEL = "[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?";
  var TLD = "(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})";
  var DOMAIN = "(?:" + LABEL + "\\.)+" + TLD;

  var CANDIDATE_RE = new RegExp(
    DOMAIN + "(?::\\d{1,5})?(?:[\\/?#][^\\s<>()]*)?",
    "gi"
  );
  var CANDIDATE_PARTS_RE = new RegExp(
    "^(" + DOMAIN + ")(?::(\\d{1,5}))?([\\/?#][\\s\\S]*)?$",
    "i"
  );
  var URL_RE = new RegExp(
    "^((?:https?:\\/\\/)?)(" + DOMAIN + ")(?::(\\d{1,5}))?([\\/?#][\\s\\S]*)?$",
    "i"
  );

  var DEFAULT_RULES = Object.create(null);
  SERVICE_GROUPS.forEach(function (group) {
    group.hosts.forEach(function (host) {
      DEFAULT_RULES[host] = group.target;
    });
  });

  function defaultRules() {
    var rules = Object.create(null);
    Object.keys(DEFAULT_RULES).forEach(function (host) {
      rules[host] = DEFAULT_RULES[host];
    });
    return rules;
  }

  function lookupTarget(host, rules) {
    var name = String(host || "").toLowerCase();
    if (rules[name]) return rules[name];
    if (name.indexOf("www.") === 0) {
      var bare = name.slice(4);
      if (rules[bare]) return rules[bare];
    }
    return null;
  }

  function isEscaped(text, at) {
    var slashes = 0;
    for (var i = at - 1; i >= 0 && text.charAt(i) === "\\"; i--) slashes++;
    return slashes % 2 === 1;
  }

  function backtickRun(text, at) {
    var length = 0;
    while (text.charAt(at + length) === "`") length++;
    return length;
  }

  /* Ranges covered by Markdown inline code or fenced code blocks. */
  function codeRanges(text) {
    var ranges = [];
    var at = 0;
    var length = text.length;

    while (at < length) {
      var open = text.indexOf("`", at);
      if (open < 0) break;
      var run = backtickRun(text, open);
      if (isEscaped(text, open)) {
        at = open + run;
        continue;
      }

      var close = -1;
      var search = open + run;
      while (search < length) {
        var next = text.indexOf("`", search);
        if (next < 0) break;
        var nextRun = backtickRun(text, next);
        if (nextRun === run && !isEscaped(text, next)) {
          close = next;
          break;
        }
        search = next + nextRun;
      }

      if (close < 0) {
        at = open + run;
        continue;
      }

      ranges.push([open, close + run]);
      at = close + run;
    }

    return ranges;
  }

  function insideRanges(ranges, index) {
    for (var i = 0; i < ranges.length; i++) {
      if (index < ranges[i][0]) return false;
      if (index < ranges[i][1]) return true;
    }
    return false;
  }

  function schemeBefore(text, start) {
    var from = Math.max(0, start - 8);
    var before = text.slice(from, start).toLowerCase();
    if (before.slice(-8) === "https://") return "https://";
    if (before.slice(-7) === "http://") return "http://";
    return "";
  }

  function prefixAllowed(text, start) {
    if (start === 0) return true;
    var previous = text.charAt(start - 1);
    if (previous === "/" || previous === "@") return false;
    return !/[a-z0-9_.-]/i.test(previous);
  }

  /*
   * Rewrites mirror links in free-form message text. Markdown code spans are
   * left alone, and the original scheme, path, query and fragment are kept.
   */
  function rewriteText(text, rules) {
    if (typeof text !== "string" || text.indexOf(".") === -1) return text;

    var ranges = codeRanges(text);
    var output = "";
    var last = 0;
    var changed = false;

    CANDIDATE_RE.lastIndex = 0;
    var match;
    while ((match = CANDIDATE_RE.exec(text)) !== null) {
      var start = match.index;
      var token = match[0];
      if (!token) {
        CANDIDATE_RE.lastIndex++;
        continue;
      }
      if (insideRanges(ranges, start)) continue;

      var scheme = schemeBefore(text, start);
      if (!scheme && !prefixAllowed(text, start)) continue;

      var following = text.charAt(start + token.length);
      if (following === "@" || following === ":") continue;

      var parts = CANDIDATE_PARTS_RE.exec(token);
      if (!parts || parts[2]) continue; // ports are left alone

      var target = lookupTarget(parts[1], rules);
      if (!target) continue;

      output += text.slice(last, start) + target + (parts[3] || "");
      last = start + token.length;
      changed = true;
    }

    if (!changed) return text;
    return output + text.slice(last);
  }

  /* Rewrites a whole URL field (embed link, button URL, etc.), or returns null. */
  function rewriteUrl(url, rules) {
    if (typeof url !== "string" || !url || url.length > 4096) return null;
    var match = URL_RE.exec(url);
    if (!match || match[3]) return null; // invalid, or has a port

    var target = lookupTarget(match[2], rules);
    if (!target) return null;

    var next = match[1] + target + (match[4] || "");
    return next === url ? null : next;
  }

  function rewriteTextProperty(object, key, rules) {
    if (!object || typeof object[key] !== "string" || object[key].indexOf(".") === -1) {
      return false;
    }
    var next = rewriteText(object[key], rules);
    if (next === object[key]) return false;
    object[key] = next;
    return true;
  }

  function rewriteUrlProperty(object, key, rules) {
    if (!object || typeof object[key] !== "string") return false;
    var next = rewriteUrl(object[key], rules);
    if (next === null) return false;
    object[key] = next;
    return true;
  }

  function rewriteEmbed(embed, rules) {
    if (!embed || typeof embed !== "object") return false;
    var changed = false;

    changed = rewriteUrlProperty(embed, "url", rules) || changed;
    if (embed.author) {
      changed = rewriteUrlProperty(embed.author, "url", rules) || changed;
    }
    if (embed.provider) {
      changed = rewriteUrlProperty(embed.provider, "url", rules) || changed;
    }

    changed = rewriteTextProperty(embed, "title", rules) || changed;
    changed = rewriteTextProperty(embed, "description", rules) || changed;

    if (Array.isArray(embed.fields)) {
      embed.fields.forEach(function (field) {
        changed = rewriteTextProperty(field, "name", rules) || changed;
        changed = rewriteTextProperty(field, "value", rules) || changed;
      });
    }

    return changed;
  }

  function rewriteComponents(components, rules) {
    if (!Array.isArray(components)) return false;
    var changed = false;

    components.forEach(function (component) {
      if (!component || typeof component !== "object") return;
      if (component.type === 2) {
        changed = rewriteUrlProperty(component, "url", rules) || changed;
      }
      if (Array.isArray(component.components)) {
        changed = rewriteComponents(component.components, rules) || changed;
      }
    });

    return changed;
  }

  /* Mutates one Discord message object in place. Returns whether it changed. */
  function rewriteMessage(message, rules) {
    if (!message || typeof message !== "object") return false;
    var changed = false;

    changed = rewriteTextProperty(message, "content", rules) || changed;

    if (Array.isArray(message.embeds)) {
      message.embeds.forEach(function (embed) {
        changed = rewriteEmbed(embed, rules) || changed;
      });
    }

    changed = rewriteComponents(message.components, rules) || changed;
    return changed;
  }

  function rewriteMessages(messages, rules) {
    if (!Array.isArray(messages)) return false;
    var changed = false;
    messages.forEach(function (message) {
      changed = rewriteMessage(message, rules) || changed;
    });
    return changed;
  }

  return {
    defaultRules: defaultRules,
    rewriteText: rewriteText,
    rewriteUrl: rewriteUrl,
    rewriteMessage: rewriteMessage,
    rewriteMessages: rewriteMessages
  };
}

/*
 * Sunbird / Discord Phoenix plugin wrapper.
 *
 * Rewrites fixer links in two places:
 *   1. Live gateway messages before Discord displays them.
 *   2. Message history and single-message API responses.
 *
 * There are no settings, no link-tap interception and no composer hook.
 * Outgoing messages are left completely untouched.
 */
(function () {
  "use strict";

  var core = createEmbedFixerCore();
  if (typeof phoenix === "undefined") return;

  var rules = core.defaultRules();

  function rewriteGatewayMessage(message) {
    if (!message || typeof message !== "object") return;
    core.rewriteMessage(message, rules);
  }

  if (phoenix.gateway && phoenix.gateway.messageCreate) {
    phoenix.hook(phoenix.gateway.messageCreate, {
      before: rewriteGatewayMessage
    });
  }

  if (phoenix.gateway && phoenix.gateway.messageUpdate) {
    phoenix.hook(phoenix.gateway.messageUpdate, {
      before: rewriteGatewayMessage
    });
  }

  function rewriteResponseData(data) {
    if (!data || typeof data !== "object") return false;
    if (Array.isArray(data)) return core.rewriteMessages(data, rules);

    var changed = false;

    if (Array.isArray(data.messages)) {
      changed = core.rewriteMessages(data.messages, rules) || changed;
    }

    if (Array.isArray(data.results)) {
      data.results.forEach(function (result) {
        if (!result || typeof result !== "object") return;
        if (Array.isArray(result.messages)) {
          changed = core.rewriteMessages(result.messages, rules) || changed;
        } else {
          changed = core.rewriteMessage(result, rules) || changed;
        }
      });
    }

    // GET /channels/{id}/messages/{id} returns a single message object.
    if (
      data.author &&
      (typeof data.content === "string" || Array.isArray(data.embeds))
    ) {
      changed = core.rewriteMessage(data, rules) || changed;
    }

    return changed;
  }

  if (phoenix.discord && typeof phoenix.discord.onResponse === "function") {
    phoenix.discord.onResponse(
      { method: "GET", pathIncludes: "/messages" },
      function (response) {
        if (!response || response.status !== 200) return;
        var data = response.json();
        if (!data || typeof data !== "object") return;

        if (rewriteResponseData(data)) {
          return { body: data };
        }
      }
    );
  }
})();

})();
