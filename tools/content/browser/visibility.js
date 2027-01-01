const visibilityDefaultTolerance = 0.5;
const visibilitySkip = "script, style, noscript, template, title, head";
const visibilityScrollable = new Set(["auto", "scroll"]);
const visibilityRect = ({ left, top, right, bottom }) => ({ left, top, right, bottom });
const visibilityVisible = ({ left, top, right, bottom }) => right > left + 0.1 && bottom > top + 0.1;

function visibilityIntersect(first, second) {
  return {
    left: Math.max(first.left, second.left), top: Math.max(first.top, second.top),
    right: Math.min(first.right, second.right), bottom: Math.min(first.bottom, second.bottom),
  };
}

function visibilityOverhang(original, visible) {
  return {
    left: Math.max(0, visible.left - original.left),
    top: Math.max(0, visible.top - original.top),
    right: Math.max(0, original.right - visible.right),
    bottom: Math.max(0, original.bottom - visible.bottom),
  };
}

function visibilityCropped(original, visible, tolerance = visibilityDefaultTolerance) {
  return Object.values(visibilityOverhang(original, visible)).some((distance) => distance > tolerance);
}

function visibilityName(element) {
  return element.id ? `${element.localName}#${element.id}` : element.localName;
}

const visibilityOpacityFilter = /opacity\(\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?%?)\s*\)/giu;
const visibilityAlphaZero = (color) => color === "transparent" ||
  /(?:^rgba\(.*[,]\s*0(?:\.0+)?\)$|\/\s*0(?:\.0+)?%?\s*\)$)/iu.test(color);

function visibilityHidden(element) {
  if (["hidden", "collapse"].includes(getComputedStyle(element).visibility)) {
    return visibilityName(element) + ":visibility";
  }
  for (let ancestor = element; ancestor; ancestor = ancestor.parentElement) {
    const style = getComputedStyle(ancestor);
    const name = visibilityName(ancestor);
    if (style.display === "none") return name + ":display-none";
    if (style.contentVisibility === "hidden") return name + ":content-visibility";
    if (style.display !== "contents") {
      if (Number(style.opacity) === 0) return name + ":opacity-zero";
      // URL filters may paint again after an opacity filter. Their effect is unknown.
      if (!/url\(/iu.test(style.filter) &&
          [...style.filter.matchAll(visibilityOpacityFilter)].some(([, amount]) => parseFloat(amount) <= 0)) {
        return name + ":filter-opacity-zero";
      }
    }
    const parent = ancestor.parentElement;
    if (parent?.matches("details:not([open])") &&
        ancestor !== [...parent.children].find((child) => child.localName === "summary")) {
      return visibilityName(parent) + ":closed-details";
    }
  }
  return null;
}

function visibilityUnsupported(style) {
  if (style.writingMode !== "horizontal-tb") return "Non-horizontal writing mode";
  if (style.transform !== "none") {
    const matrix = new DOMMatrixReadOnly(style.transform);
    if (!matrix.is2D || matrix.b || matrix.c || matrix.a !== 1 || matrix.d !== 1) return "Non-translational transform";
  }
  if (style.rotate && style.rotate !== "none") return "Individual rotation";
  if (style.scale && style.scale !== "none") return "Individual scale";
  if ([style.maskImage, style.webkitMaskImage, style.maskBorderSource].some((value) => value && value !== "none")) return "CSS mask";
  if (style.filter !== "none" && style.filter.replace(visibilityOpacityFilter, "").trim()) return "Non-opacity filter";
  if (style.clipPath !== "none" && !/^inset\(.*\)$/.test(style.clipPath)) return "Nonrectangular clip-path";
  if (style.mixBlendMode && style.mixBlendMode !== "normal") return "Paint blending";
  if ([style.lineClamp, style.webkitLineClamp].some((value) => value && value !== "none" && value !== "0")) return "Line clamping";
  if (style.contentVisibility === "auto") {
    return "Deferred rendering with content-visibility:auto";
  }
  return null;
}

function visibilityClientBox(element) {
  const box = element.getBoundingClientRect();
  if (!element.clientWidth && getComputedStyle(element).display === "inline") return visibilityRect(box);
  const { top, left } = box;
  const x = left + element.clientLeft;
  const y = top + element.clientTop;
  return { left: x, top: y, right: x + element.clientWidth, bottom: y + element.clientHeight };
}

function visibilityInsetClip(style, box) {
  const parts = style.clipPath.slice(6, -1).trim().split(/\s+/);
  if (parts.length > 4 || parts.some((part) => !/^-?\d+(?:\.\d+)?(?:px|%)$/.test(part))) return null;
  const pixel = (part, size) => part.endsWith("%") ? parseFloat(part) * size / 100 : parseFloat(part);
  const [a, b = a, c = a, d = b] = parts;
  return {
    top: box.top + pixel(a, box.bottom - box.top), right: box.right - pixel(b, box.right - box.left),
    bottom: box.bottom - pixel(c, box.bottom - box.top), left: box.left + pixel(d, box.right - box.left),
  };
}

function visibilityClipRects(element, compensatedScroller, target, elementBox = false) {
  const clips = [];
  let absoluteDescendant = false;
  for (let ancestor = element; ancestor; ancestor = ancestor.parentElement) {
    const style = getComputedStyle(ancestor);
    const name = visibilityName(ancestor);
    if (style.display === "contents") continue;
    const unsupported = visibilityUnsupported(style);
    if (unsupported) return { clips, unsupported: `${name}: ${unsupported}` };
    const overflowClips = style.display !== "inline";
    const clipsX = overflowClips && style.overflowX !== "visible";
    const clipsY = overflowClips && style.overflowY !== "visible";
    const clipsPaint = style.contain.split(" ").some((kind) => ["paint", "strict", "content"].includes(kind));
    const isDocument = [document.body, document.documentElement].includes(ancestor);
    if (style.clipPath !== "none") {
      const rect = visibilityInsetClip(style, visibilityRect(ancestor.getBoundingClientRect()));
      if (!rect) return { clips, unsupported: `${name}: unsupported inset syntax` };
      clips.push({ element: name, kind: "inset", x: true, y: true, rect });
    }
    if (style.clip !== "auto" && ["absolute", "fixed"].includes(style.position)) {
      const parts = style.clip.match(/^rect\((.*)\)$/)?.[1].split(",").map((part) => part.trim());
      if (parts?.length !== 4 || parts.some((part) => part !== "auto" && !/^-?\d+(?:\.\d+)?px$/.test(part))) {
        return { clips, unsupported: `${name}: unsupported legacy clip syntax` };
      }
      const { left, top, right, bottom } = ancestor.getBoundingClientRect();
      const clip = (part, origin, fallback) => part === "auto" ? fallback : origin + parseFloat(part);
      clips.push({
        element: name, kind: "legacy-clip", x: true, y: true,
        rect: {
          top: clip(parts[0], top, top), right: clip(parts[1], left, right),
          bottom: clip(parts[2], top, bottom), left: clip(parts[3], left, left),
        },
      });
    }
    if (!isDocument && (!elementBox || ancestor !== element) && (clipsX || clipsY || clipsPaint)) {
      if (absoluteDescendant && style.position === "static" && style.transform === "none" && !clipsPaint) {
        return { clips, unsupported: `${name}: out-of-flow descendant crosses clipping context` };
      }
      if ([style.overflowX, style.overflowY].includes("clip") &&
          style.overflowClipMargin && style.overflowClipMargin !== "0px") {
        return { clips, unsupported: `${name}: overflow-clip-margin` };
      }
      const compensated = ancestor === compensatedScroller;
      const scrollsX = visibilityScrollable.has(style.overflowX) && ancestor.scrollWidth - ancestor.clientWidth > visibilityDefaultTolerance;
      const scrollsY = visibilityScrollable.has(style.overflowY) && ancestor.scrollHeight - ancestor.clientHeight > visibilityDefaultTolerance;
      clips.push({
        element: name, kind: "overflow", declaredTarget: ancestor === target,
        x: clipsPaint || (clipsX && !(compensated && scrollsX)),
        y: clipsPaint || (clipsY && !(compensated && scrollsY)), rect: visibilityClientBox(ancestor),
      });
    }
    if (style.position !== "static") absoluteDescendant = false;
    if (["absolute", "fixed"].includes(style.position)) absoluteDescendant = true;
  }
  return { clips, unsupported: null };
}

function visibilityApplyClips(base, clips) {
  let visible = base;
  for (const { x, y, rect } of clips) {
    visible = {
      left: x ? Math.max(visible.left, rect.left) : visible.left,
      top: y ? Math.max(visible.top, rect.top) : visible.top,
      right: x ? Math.min(visible.right, rect.right) : visible.right,
      bottom: y ? Math.min(visible.bottom, rect.bottom) : visible.bottom,
    };
  }
  return visible;
}

function visibilityRange(node, start = 0, end = node.length) {
  const range = document.createRange();
  range.setStart(node, start);
  range.setEnd(node, end);
  return [...range.getClientRects()].map(visibilityRect).filter(visibilityVisible);
}

function visibilityDocumentConstraints(element) {
  const root = document.documentElement;
  const rtl = getComputedStyle(root).direction === "rtl";
  const fixed = visibilityHasFixedAncestor(element);
  const x = fixed ? 0 : -window.scrollX;
  const y = fixed ? 0 : -window.scrollY;
  const verticalOverflow = [root, document.body].some((node) =>
    node && ["hidden", "clip"].includes(getComputedStyle(node).overflowY));
  return [{
    element: "document", kind: "document-bounds", x: true, y: true,
    rect: {
      left: rtl && !fixed ? x + root.clientWidth - root.scrollWidth : x,
      right: x + root.clientWidth,
      top: y,
      bottom: y + (fixed || verticalOverflow ? root.clientHeight : Math.max(root.scrollHeight, root.clientHeight)),
    },
  }];
}

function visibilityHasFixedAncestor(element) {
  for (let ancestor = element; ancestor; ancestor = ancestor.parentElement) {
    if (getComputedStyle(ancestor).position === "fixed") return true;
  }
  return false;
}

function visibilityElement(element, { constraints = [] } = {}) {
  const rect = visibilityRect(element.getBoundingClientRect());
  const layout = element.getClientRects().length > 0;
  const hiddenBy = visibilityHidden(element);
  const { clips, unsupported } = hiddenBy ? { clips: [], unsupported: null } :
    visibilityClipRects(element, undefined, undefined, true);
  const allClips = [...clips, ...constraints];
  const clipped = visibilityApplyClips(rect, allClips);
  return { layout, rect, visible: !hiddenBy && visibilityVisible(clipped) ? clipped : null,
    hiddenBy, unsupported: unsupported ? [unsupported] : [], clips: allClips };
}

function visibilityFull(rect, visible, tolerance) {
  return visibilityVisible(visible) && !visibilityCropped(rect, visible, tolerance);
}

function visibilityPaintedSubstrings(node, start, end, clips, tolerance) {
  if (typeof Intl.Segmenter !== "function") return [];
  const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
  const retained = [];
  for (const { index, segment } of segmenter.segment(node.data.slice(start, end))) {
    const from = start + index;
    const to = from + segment.length;
    const rects = visibilityRange(node, from, to);
    if (!rects.length || !rects.every((rect) => visibilityFull(rect, visibilityApplyClips(rect, clips), tolerance))) continue;
    const previous = retained.at(-1);
    if (previous?.end === from) {
      previous.end = to;
      previous.text += segment;
    } else {
      retained.push({ start: from, end: to, text: segment });
    }
  }
  return retained;
}

function visibilityObstructionCandidate(element) {
  const style = getComputedStyle(element);
  if (Number(style.opacity) === 0 || visibilityHidden(element)) return null;
  if (element.matches("svg, img, video, canvas, iframe") ||
      style.backgroundImage !== "none" || !visibilityAlphaZero(style.backgroundColor) ||
      style.backdropFilter && style.backdropFilter !== "none" ||
      style.filter !== "none" || style.mixBlendMode && style.mixBlendMode !== "normal" ||
      [...element.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.data.trim())) {
    return visibilityName(element);
  }
  for (const pseudo of ["::before", "::after"]) {
    if (!["none", "normal"].includes(getComputedStyle(element, pseudo).content)) return visibilityName(element) + pseudo;
  }
  return null;
}

function visibilityObstructionSamples(rect, owner, cache = new Map()) {
  const viewport = { left: 0, top: 0, right: document.documentElement.clientWidth, bottom: document.documentElement.clientHeight };
  const inside = visibilityIntersect(rect, viewport);
  if (!visibilityVisible(inside)) return [];
  return [0.2, 0.5, 0.8].map((proportion) => {
    const x = inside.left + (inside.right - inside.left) * proportion;
    const y = (inside.top + inside.bottom) / 2;
    const stack = document.elementsFromPoint(x, y);
    const ownerIndex = stack.findIndex((element) => owner.contains(element) ||
      (element.contains(owner) && !element.matches("html,body")));
    let coveredBy = null;
    for (const element of stack.slice(0, Math.max(ownerIndex, 0))) {
      if (!cache.has(element)) cache.set(element, visibilityObstructionCandidate(element));
      coveredBy = cache.get(element);
      if (coveredBy) break;
    }
    return { x, y, hitStack: stack.slice(0, 8).map(visibilityName), coveredBy, ownerFound: ownerIndex !== -1 };
  });
}

function visibilityText(target, { constraints = [], compensatedScroller, exclude,
  documentBounds = false, includeVisibleText = false, probeObstruction = false, tolerance = visibilityDefaultTolerance } = {}) {
  const ownerInfo = new Map();
  const fragments = [];
  const hidden = [];
  const nodes = [];
  const omitted = [];
  const missing = [];
  const segments = [];
  const unsupported = new Set();
  const paintCache = new Map();
  const obstructions = [];
  const walker = document.createTreeWalker(target, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const owner = node.parentElement;
    const text = node.data;
    const trimmed = text.trim();
    if (!trimmed || owner.closest(visibilitySkip)) continue;
    const element = visibilityName(owner);
    if (exclude?.(owner)) {
      omitted.push({ text, element });
      continue;
    }
    if (!ownerInfo.has(owner)) {
      const style = getComputedStyle(owner);
      const transparent = visibilityAlphaZero(style.webkitTextFillColor || style.color);
      const alternativePaint = transparent && (style.textShadow !== "none" ||
        parseFloat(style.webkitTextStrokeWidth || "0") !== 0 || style.backgroundClip.split(/,\\s*/).includes("text"));
      const hiddenBy = visibilityHidden(owner) ?? (transparent && !alternativePaint ? element + ":transparent-text" : null);
      const geometry = hiddenBy ? { clips: [], unsupported: null } : visibilityClipRects(owner, compensatedScroller, target);
      if (alternativePaint && !geometry.unsupported) geometry.unsupported = element + ": transparent fill with additional paint";
      const clips = documentBounds ? [...geometry.clips, ...visibilityDocumentConstraints(owner)] : geometry.clips;
      ownerInfo.set(owner, { ...geometry, clips, hiddenBy });
    }
    const ownerEntry = ownerInfo.get(owner);
    const start = text.length - text.trimStart().length;
    const end = start + trimmed.length;
    const rects = visibilityRange(node, start, end);
    const layout = owner.getClientRects().length > 0 || rects.length > 0;
    if (ownerEntry.hiddenBy) {
      hidden.push({ text, element, hiddenBy: ownerEntry.hiddenBy, layout, rects });
      continue;
    }
    if (ownerEntry.unsupported) unsupported.add(ownerEntry.unsupported);
    if (!rects.length) missing.push({ text, element, layout });
    const clips = [...ownerEntry.clips, ...constraints];
    const measured = rects.map((rect) => ({ rect, visible: visibilityApplyClips(rect, clips) }));
    const completeNode = measured.length > 0 && measured.every(({ rect, visible }) => visibilityFull(rect, visible, tolerance));
    const obstructed = probeObstruction ? measured.flatMap(({ visible }) =>
      visibilityObstructionSamples(visible, owner, paintCache).filter(({ coveredBy }) => coveredBy)) : [];
    if (obstructed.length) obstructions.push({ text, element, samples: obstructed });
    nodes.push(node);
    fragments.push(...measured.map(({ rect, visible }) => ({
      text, element, rect, visible, clips, complete: visibilityFull(rect, visible, tolerance),
    })));
    if (includeVisibleText && !ownerEntry.unsupported && !obstructed.length) {
      const proven = completeNode ? [{ start, end, text: trimmed }] :
        visibilityPaintedSubstrings(node, start, end, clips, tolerance);
      segments.push(...proven.map((segment) => ({ element, ...segment })));
    }
  }
  const complete = fragments.length > 0 && !hidden.length && !missing.length && !unsupported.size && !obstructions.length &&
    fragments.every((fragment) => fragment.complete);
  return { fragments, hidden, nodes, omitted, missing, segments, obstructions, unsupported: [...unsupported], complete,
    visibleText: segments.map((segment) => segment.text).join(" ") };
}
