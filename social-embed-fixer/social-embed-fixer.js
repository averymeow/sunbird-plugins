// @description Opens social-media embed-fixer links as their original links so Android can hand them to the official apps
// @version 1.1.2
// @author averymeow
// @permissions gateway discord messages hooks
// @platform android

(function () {
"use strict";

/*
 * Embed-fixer link rewriter factory.
 *
 * Turns links on public embed-fixer mirrors back into links on the real site,
 * so Android can hand them to the official app through normal App Links.
 * Pure functions only: no network, no Phoenix dependency, and no globals.
 *
 * Sunbird runs plugins with a frozen global object, so the factory keeps its
 * API in a local variable instead of attaching it to the global namespace.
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

  var HOST_RE = new RegExp("^" + DOMAIN + "$", "i");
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

  function cleanHost(value) {
    var host = String(value == null ? "" : value).trim().toLowerCase();
    host = host.replace(/^[a-z][a-z0-9+.-]*:\/\//, "");
    host = host.split(/[\/?#]/, 1)[0];
    if (!host || host.charAt(0) === "[") return "";
    host = host.split(":", 1)[0].replace(/\.+$/, "");
    if (host.length > 253 || host.indexOf("..") !== -1 || !HOST_RE.test(host)) {
      return "";
    }
    return host;
  }

  /*
   * Builds a host -> official host lookup from the built-in list plus optional
   * "from=to" pairs separated by commas, semicolons or newlines.
   */
  function buildRules(custom) {
    var rules = defaultRules();
    if (typeof custom !== "string" || !custom.trim()) return rules;

    custom.split(/[,\n;]+/).forEach(function (part) {
      var equals = part.indexOf("=");
      if (equals < 1) return;
      var from = cleanHost(part.slice(0, equals));
      var to = cleanHost(part.slice(equals + 1));
      if (!from || !to || from === to) return;
      rules[from] = to;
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

  function bareHost(host) {
    var name = String(host || "").toLowerCase();
    return name.indexOf("www.") === 0 ? name.slice(4) : name;
  }

  /*
   * Common official hosts that Android's installed apps do not always claim.
   * Apps register App Links for one canonical host, so normalize these before
   * handing the URL to Android.
   */
  var OFFICIAL_ALIASES = {
    "twitter.com": "x.com",
    "mobile.twitter.com": "x.com",
    "m.twitter.com": "x.com",
    "m.instagram.com": "www.instagram.com"
  };

  /*
   * The canonical official host for `host`, or null when `host` is not one of
   * the supported social sites. This also adds the `www.` prefix that some
   * apps (notably Instagram) register for App Links when the link omitted it.
   */
  function canonicalOfficialHost(host, rules) {
    var name = String(host || "").toLowerCase();
    if (OFFICIAL_ALIASES[name]) return OFFICIAL_ALIASES[name];

    var wanted = bareHost(name);
    var matched = null;
    SERVICE_GROUPS.forEach(function (group) {
      if (!matched && bareHost(group.target) === wanted) {
        matched = group.target;
      }
    });
    if (matched) return matched;

    var custom = Object.keys(rules || {});
    for (var i = 0; i < custom.length; i++) {
      var target = String(rules[custom[i]] || "");
      if (target && bareHost(target) === wanted) return target;
    }
    return null;
  }

  /*
   * The official URL to hand to Android for a tapped link, or null when the
   * link is not one of the supported social sites. Fixer links are rewritten
   * first; links already on an official host are canonicalized and returned
   * with a scheme.
   */
  function openTarget(url, rules) {
    if (typeof url !== "string" || !url || url.length > 4096) return null;
    var match = URL_RE.exec(url);
    if (!match || match[3]) return null;

    var scheme = match[1] || "https://";
    if (!/^https?:\/\//i.test(scheme)) return null;

    var host = match[2].toLowerCase();
    var target = lookupTarget(host, rules) || canonicalOfficialHost(host, rules);
    if (!target) return null;

    return scheme + target + (match[4] || "");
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
    SERVICE_GROUPS: SERVICE_GROUPS,
    defaultRules: defaultRules,
    buildRules: buildRules,
    cleanHost: cleanHost,
    rewriteText: rewriteText,
    rewriteUrl: rewriteUrl,
    openTarget: openTarget,
    rewriteMessage: rewriteMessage,
    rewriteMessages: rewriteMessages
  };
}

if (typeof module === "object" && module && module.exports) {
  module.exports = createEmbedFixerCore;
}


/*
 * Sunbird / Discord Phoenix plugin wrapper.
 *
 * Rewrites fixer links in three places:
 *   1. Live gateway messages before Discord displays them.
 *   2. Message history and single-message API responses.
 *   3. Text in the composer right before it is sent.
 *
 * Only the host changes; paths, query strings and fragments stay intact.
 */
(function () {
  "use strict";

  var core = createEmbedFixerCore();
  if (typeof phoenix === "undefined") return;

  var settings = phoenix.settings.define({
    customRules: {
      type: "text",
      title: "Extra fixer domains",
      description:
        "Comma-separated from=to hosts for mirrors not built in, e.g. fixer.example=x.com",
      default: ""
    },
    openInApps: {
      type: "switch",
      title: "Open links in the official apps",
      description:
        "Hand taps on supported social links straight to Android instead of Discord's in-app browser",
      default: true
    }
  });

  function currentRules() {
    return core.buildRules(settings.customRules);
  }

  function rewriteGatewayMessage(message) {
    if (!message || typeof message !== "object") return;
    core.rewriteMessage(message, currentRules());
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

  function rewriteResponseData(data, rules) {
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

        if (rewriteResponseData(data, currentRules())) {
          return { body: data };
        }
      }
    );
  }

  if (phoenix.messages && typeof phoenix.messages.onSend === "function") {
    phoenix.messages.onSend(function (text) {
      if (typeof text !== "string" || text.indexOf(".") === -1) return;
      var rewritten = core.rewriteText(text, currentRules());
      if (rewritten !== text) return rewritten;
    });
  }

  /*
   * Android link handoff.
   *
   * Discord normally sends taps on text links to its in-app browser. The
   * linkPress view event carries the tapped URL, so intercept links to the
   * supported social sites and open them through Android's Linking host
   * method instead. ACTION_VIEW then lets the installed official app claim
   * the link through its App Links.
   *
   * These are Phoenix host module IDs from Sunbird's Phoenix 356207 schema
   * (Linking module 37, openURL method 150). phoenix.bridge and
   * phoenix.ui.onEvent only exist when the plugin is granted "hooks".
   */
  var LINKING_MODULE = 37;
  var LINKING_OPEN_URL = 150;

  function warn(message) {
    if (phoenix.log && typeof phoenix.log.warn === "function") {
      phoenix.log.warn(message);
    }
  }

  function openWithAndroid(url) {
    if (!phoenix.bridge || typeof phoenix.bridge.invoke !== "function") {
      return false;
    }
    try {
      return phoenix.bridge.invoke(LINKING_MODULE, LINKING_OPEN_URL, { url: url }) === true;
    } catch (error) {
      warn("Linking.openURL failed: " + error);
      return false;
    }
  }

  if (
    phoenix.ui &&
    typeof phoenix.ui.onEvent === "function" &&
    phoenix.bridge &&
    typeof phoenix.bridge.invoke === "function"
  ) {
    try {
      phoenix.ui.onEvent(
        "linkPress",
        function (event) {
          if (settings.openInApps === false) return false;
          var payload = event && event.payload;
          var url = payload && typeof payload === "object" ? payload.url : null;
          if (typeof url !== "string" || !url) return false;

          var target = core.openTarget(url, currentRules());
          if (!target) return false;

          // Returning true consumes the press so Discord's browser never opens.
          // If the native call is unavailable, let Discord handle the tap.
          return openWithAndroid(target);
        },
        { intercept: true }
      );
    } catch (error) {
      warn("linkPress interception unavailable: " + error);
    }
  }
})();

})();
