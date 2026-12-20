// Product imagery: a soft studio still life per product shape, tinted by the
// selected variant's colour. Pure SVG so the catalogue renders crisply at any
// size without external image hosting.

import { useId } from "react";
import type { ArtShape, Product } from "@/lib/types";

type Art = Product["art"];

function mix(hex: string, amt: number, to = "#000000"): string {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const a = p(hex.length === 7 ? hex : "#999999");
  const b = p(to);
  return `#${a.map((v, i) => Math.round(v + (b[i] - v) * amt).toString(16).padStart(2, "0")).join("")}`;
}

export function ProductArt({ art, colour, className = "", label, rounded = true }: { art: Art; colour?: string; className?: string; label?: string; rounded?: boolean }) {
  const body = colour ?? art.body;
  const dark = mix(body, 0.28);
  const light = mix(body, 0.35, "#ffffff");
  const acc = art.accent;
  const id = useId().replace(/\W/g, ""); // unique, so a hidden copy can't break a visible one
  return (
    <svg viewBox="0 0 200 200" className={className} role="img" aria-label={label ?? art.shape} preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id={`bg-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={mix(art.backdrop, 0.0)} />
          <stop offset="1" stopColor={mix(art.backdrop, 0.08)} />
        </linearGradient>
        <linearGradient id={`b-${id}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor={light} />
          <stop offset="0.45" stopColor={body} />
          <stop offset="1" stopColor={dark} />
        </linearGradient>
        <radialGradient id={`sh-${id}`} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#000" stopOpacity="0.22" />
          <stop offset="1" stopColor="#000" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="200" height="200" rx={rounded ? 0 : 0} fill={`url(#bg-${id})`} />
      <rect y="142" width="200" height="58" fill={mix(art.backdrop, 0.05)} />
      <ellipse cx="100" cy="158" rx="62" ry="9" fill={`url(#sh-${id})`} />
      <g className="product-art" style={{ transformOrigin: "100px 120px" }}>
        <Shape shape={art.shape} fill={`url(#b-${id})`} body={body} dark={dark} light={light} acc={acc} />
      </g>
    </svg>
  );
}

function Shape({ shape, fill, body, dark, light, acc }: { shape: ArtShape; fill: string; body: string; dark: string; light: string; acc: string }) {
  switch (shape) {
    case "mug":
      return (
        <g>
          <path d="M128 92c18 0 22 26 4 32" fill="none" stroke={dark} strokeWidth="9" strokeLinecap="round" />
          <path d="M66 74h66v66c0 10-8 17-18 17H84c-10 0-18-7-18-17z" fill={fill} />
          <ellipse cx="99" cy="74" rx="33" ry="7" fill={dark} />
          <ellipse cx="99" cy="74" rx="29" ry="5" fill={mix(body, 0.5)} />
          <path d="M66 92h66" stroke={light} strokeOpacity="0.35" strokeWidth="2" />
        </g>
      );
    case "bowl":
      return (
        <g>
          <path d="M44 100h112c0 32-24 56-56 56s-56-24-56-56z" fill={fill} />
          <ellipse cx="100" cy="100" rx="56" ry="12" fill={dark} />
          <ellipse cx="100" cy="100" rx="51" ry="9" fill={light} opacity="0.9" />
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <circle key={i} cx={70 + i * 12} cy={122 + (i % 2) * 8} r="1.6" fill={dark} opacity="0.5" />
          ))}
        </g>
      );
    case "plate":
      return (
        <g>
          <ellipse cx="100" cy="128" rx="74" ry="24" fill={dark} />
          <ellipse cx="100" cy="124" rx="74" ry="24" fill={fill} />
          <ellipse cx="100" cy="124" rx="50" ry="15" fill={light} opacity="0.7" />
          <ellipse cx="100" cy="124" rx="74" ry="24" fill="none" stroke={acc} strokeOpacity="0.5" strokeWidth="1.5" />
        </g>
      );
    case "teapot":
      return (
        <g>
          <path d="M60 104c-22-6-26-22-24-30 10 6 18 14 26 18" fill={fill} />
          <path d="M140 92c16-2 24 10 18 26s-16 16-20 14" fill="none" stroke={dark} strokeWidth="8" strokeLinecap="round" />
          <ellipse cx="100" cy="116" rx="44" ry="40" fill={fill} />
          <ellipse cx="100" cy="80" rx="24" ry="6" fill={dark} />
          <circle cx="100" cy="72" r="5" fill={acc} />
          <path d="M86 52c8-10 20-10 28 0" fill="none" stroke={acc} strokeWidth="4" strokeLinecap="round" />
        </g>
      );
    case "jug":
      return (
        <g>
          <path d="M126 84c20 4 18 40 0 44" fill="none" stroke={dark} strokeWidth="8" strokeLinecap="round" />
          <path d="M70 62h56l-6 18c10 12 12 30 8 52-2 14-10 24-24 24h-12c-14 0-22-10-24-24-4-22-2-40 8-52z" fill={fill} />
          <path d="M70 62l-10-4 14 0z" fill={dark} />
          <ellipse cx="98" cy="62" rx="28" ry="5" fill={dark} />
        </g>
      );
    case "glass":
      return (
        <g opacity="0.95">
          {[0, 1].map((i) => (
            <g key={i} transform={`translate(${i * 46 - 23} ${i * 6})`}>
              <path d="M78 70h44l-5 80c-1 6-5 8-10 8H93c-5 0-9-2-10-8z" fill={body} fillOpacity="0.45" stroke={dark} strokeOpacity="0.5" strokeWidth="1.5" />
              <path d="M84 120h32l-2 30c0 4-3 6-7 6H93c-4 0-7-2-7-6z" fill={acc} fillOpacity="0.35" />
              <path d="M86 76l-2 60" stroke="#fff" strokeOpacity="0.7" strokeWidth="3" strokeLinecap="round" />
            </g>
          ))}
        </g>
      );
    case "carafe":
      return (
        <g>
          <path d="M88 44h24v28c18 10 26 30 22 58-3 18-14 26-34 26s-31-8-34-26c-4-28 4-48 22-58z" fill={body} fillOpacity="0.5" stroke={dark} strokeOpacity="0.5" strokeWidth="1.5" />
          <path d="M72 114c18 6 38 6 56 0 2 22-6 40-28 40s-30-18-28-40z" fill={acc} fillOpacity="0.4" />
          <path d="M80 92c-4 14-4 30 0 44" stroke="#fff" strokeOpacity="0.7" strokeWidth="4" strokeLinecap="round" />
          <rect x="86" y="38" width="28" height="8" rx="3" fill={dark} />
        </g>
      );
    case "candle":
      return (
        <g>
          <path d="M100 50c-6 8-6 14 0 18 6-4 6-10 0-18z" fill="#f2b04a" />
          <path d="M100 57c-2 4-2 7 0 9 2-2 2-5 0-9z" fill="#fff3d0" />
          <rect x="99" y="66" width="2" height="12" fill="#2a2420" />
          <path d="M64 82h72v62c0 8-6 13-14 13H78c-8 0-14-5-14-13z" fill={fill} />
          <ellipse cx="100" cy="82" rx="36" ry="7" fill={dark} />
          <ellipse cx="100" cy="82" rx="31" ry="5" fill="#efe5d2" />
          <rect x="74" y="106" width="52" height="26" rx="2" fill="#fbf7ef" />
          <path d="M82 116h36M86 123h28" stroke={acc} strokeWidth="2" strokeLinecap="round" />
        </g>
      );
    case "vase":
      return (
        <g>
          <path d="M100 32c-4 14 2 22 0 34" stroke={acc} strokeWidth="2.5" fill="none" />
          <path d="M96 40c-14-4-20 4-22 10 10 2 18-2 22-10z" fill={acc} opacity="0.85" />
          <path d="M104 50c14-6 22 0 24 6-10 4-18 0-24-6z" fill={acc} opacity="0.7" />
          <path d="M88 64h24c0 10 22 22 22 50 0 26-16 42-34 42s-34-16-34-42c0-28 22-40 22-50z" fill={fill} />
          <ellipse cx="100" cy="64" rx="12" ry="3" fill={dark} />
        </g>
      );
    case "lamp":
      return (
        <g>
          <path d="M68 50h64l14 46H54z" fill={light} />
          <path d="M68 50h64l14 46H54z" fill={body} fillOpacity="0.35" />
          <rect x="97" y="96" width="6" height="36" fill={dark} />
          <path d="M72 156c0-18 12-26 28-26s28 8 28 26z" fill={fill} />
          <ellipse cx="100" cy="96" rx="46" ry="6" fill="#fff6dc" opacity="0.8" />
        </g>
      );
    case "throw":
      return (
        <g>
          <path d="M44 84c20-8 92-8 112 0v58c-20 10-92 10-112 0z" fill={fill} />
          <path d="M44 104c20-8 92-8 112 0M44 124c20-8 92-8 112 0" stroke={dark} strokeOpacity="0.35" strokeWidth="3" fill="none" />
          {Array.from({ length: 12 }).map((_, i) => (
            <path key={i} d={`M${50 + i * 9} 146v10`} stroke={dark} strokeWidth="2" strokeLinecap="round" />
          ))}
          <path d="M44 84c20-8 92-8 112 0" stroke={light} strokeWidth="3" fill="none" />
        </g>
      );
    case "cushion":
      return (
        <g>
          <path d="M48 70c18 6 86 6 104 0 6 22 6 58 0 80-18-6-86-6-104 0-6-22-6-58 0-80z" fill={fill} />
          <path d="M56 80c16 4 72 4 88 0M56 140c16-4 72-4 88 0" stroke={dark} strokeOpacity="0.25" strokeWidth="2" fill="none" />
          <circle cx="100" cy="110" r="4" fill={dark} />
        </g>
      );
    case "tote":
      return (
        <g>
          <path d="M80 82c0-30 40-30 40 0" fill="none" stroke={dark} strokeWidth="5" />
          <path d="M60 80h80l8 76H52z" fill={fill} />
          <rect x="82" y="104" width="36" height="22" rx="2" fill={acc} opacity="0.85" />
        </g>
      );
    case "planter":
      return (
        <g>
          <path d="M100 96c-2-20-14-34-30-38 4 18 14 32 30 38z" fill="#6f8a4f" />
          <path d="M100 96c4-24 18-40 36-44-4 22-18 38-36 44z" fill="#86a061" />
          <path d="M100 98c-10-14-26-16-36-12 10 10 22 14 36 12z" fill="#5d7a42" />
          <path d="M66 96h68l-8 56c-1 5-5 8-10 8H84c-5 0-9-3-10-8z" fill={fill} />
          <rect x="62" y="92" width="76" height="10" rx="3" fill={dark} />
        </g>
      );
    case "board":
      return (
        <g>
          <path d="M40 112l100-26c10-2 18 4 20 12l2 6c2 8-2 16-12 18L50 148c-8 2-16-2-18-10l-2-8c-2-8 2-16 10-18z" fill={dark} />
          <path d="M40 106l100-26c10-2 18 4 20 12l2 6c2 8-2 16-12 18L50 142c-8 2-16-2-18-10l-2-8c-2-8 2-16 10-18z" fill={fill} />
          <path d="M52 118l90-24M56 128l90-24" stroke={dark} strokeOpacity="0.25" strokeWidth="1.5" />
          <circle cx="148" cy="98" r="4" fill={mix(body, 0.5)} />
        </g>
      );
    case "knife":
      return (
        <g transform="rotate(-24 100 110)">
          <path d="M34 108h88v12H48c-8 0-14-4-14-12z" fill="#d9dde2" />
          <path d="M34 108h88v4H40z" fill="#f4f6f8" />
          <rect x="120" y="104" width="8" height="20" rx="2" fill="#9aa1a8" />
          <rect x="128" y="105" width="46" height="18" rx="7" fill={fill} />
          <circle cx="142" cy="114" r="2" fill="#c9ced3" />
          <circle cx="160" cy="114" r="2" fill="#c9ced3" />
        </g>
      );
    case "pan":
      return (
        <g>
          <path d="M138 112l36-11c4-1 6 4 2 6l-36 13z" fill={dark} />
          <ellipse cx="94" cy="120" rx="52" ry="18" fill={dark} />
          <path d="M42 112h104v14c0 14-24 26-52 26s-52-12-52-26z" fill={fill} />
          <ellipse cx="94" cy="112" rx="52" ry="14" fill={mix(body, 0.45)} />
          <ellipse cx="94" cy="112" rx="44" ry="10" fill="#2b2a2c" opacity="0.6" />
        </g>
      );
    case "apron":
      return (
        <g>
          <path d="M84 40c0 14 32 14 32 0" fill="none" stroke={dark} strokeWidth="3" />
          <path d="M80 44h40v24l30 6-6 84H56l-6-84 30-6z" fill={fill} />
          <path d="M50 74c-14 4-18 14-20 22M150 74c14 4 18 14 20 22" stroke={dark} strokeWidth="3" fill="none" strokeLinecap="round" />
          <rect x="78" y="110" width="44" height="26" rx="3" fill={dark} opacity="0.25" />
        </g>
      );
    case "basket":
      return (
        <g>
          <path d="M52 86h96l-10 66c-1 5-5 8-10 8H72c-5 0-9-3-10-8z" fill={fill} />
          {[0, 1, 2, 3, 4].map((i) => (
            <path key={i} d={`M${54 - i * -0.5} ${98 + i * 12}h${92 - i * 3}`} stroke={dark} strokeOpacity="0.35" strokeWidth="3" />
          ))}
          <ellipse cx="100" cy="86" rx="48" ry="8" fill={dark} />
          <path d="M70 86c4-18 56-18 60 0" fill="none" stroke={dark} strokeWidth="4" />
        </g>
      );
    case "diffuser":
      return (
        <g>
          {[-14, -5, 4, 13].map((dx, i) => (
            <path key={i} d={`M100 96l${dx * 2.4} -${54 + (i % 2) * 8}`} stroke="#5b4636" strokeWidth="2.2" strokeLinecap="round" />
          ))}
          <path d="M80 96h40c10 10 14 22 14 34 0 16-12 26-34 26s-34-10-34-26c0-12 4-24 14-34z" fill={body} fillOpacity="0.55" stroke={dark} strokeOpacity="0.4" />
          <path d="M70 128c20 6 40 6 60 0 0 16-12 26-30 26s-30-10-30-26z" fill={acc} fillOpacity="0.45" />
          <rect x="88" y="88" width="24" height="10" rx="2" fill={dark} />
        </g>
      );
    case "tray":
    default:
      return (
        <g>
          <path d="M34 120l18-22h96l18 22-14 22H48z" fill={dark} />
          <path d="M34 116l18-22h96l18 22-14 22H48z" fill={fill} />
          <path d="M58 104h84l10 12-8 12H56l-8-12z" fill={light} opacity="0.5" />
          <circle cx="100" cy="116" r="8" fill={acc} opacity="0.8" />
        </g>
      );
  }
}
