import type { RemoteScreenPointer, RemoteTapRipple, UiLanguage } from "../types";

interface CollabPointerOverlayProps {
  pointers: RemoteScreenPointer[];
  ripples: RemoteTapRipple[];
  visible: boolean;
  language: UiLanguage;
}

export function CollabPointerOverlay({
  pointers,
  ripples,
  visible,
  language,
}: CollabPointerOverlayProps) {
  if (!visible || (pointers.length === 0 && ripples.length === 0)) {
    return null;
  }

  const isRu = language === "ru";

  return (
    <div className="collab-pointer-overlay" aria-hidden="true">
      {ripples.map((r) => {
        const isTouch = r.pointerType === "touch" || r.pointerType === "pen";
        return (
          <div
            key={r.id}
            className={`collab-tap-ripple ${isTouch ? "touch" : "mouse"}`}
            style={{
              left: `${(r.x * 100).toFixed(3)}%`,
              top: `${(r.y * 100).toFixed(3)}%`,
              borderColor: r.senderColor,
              ["--ripple-color" as string]: r.senderColor,
            }}
          >
            <span
              className="collab-tap-core"
              style={{ background: r.senderColor }}
            />
            <span
              className="collab-tap-badge"
              style={{ background: r.senderColor }}
            >
              {isTouch ? (isRu ? "Тап" : "Tap") : isRu ? "Клик" : "Click"} ·{" "}
              {r.senderName}
            </span>
          </div>
        );
      })}

      {pointers.map((p) => {
        const isTouch = p.pointerType === "touch" || p.pointerType === "pen";
        return (
          <div
            key={p.senderId}
            className={`collab-remote-cursor ${isTouch ? "is-touch" : "is-mouse"}`}
            style={{
              transform: `translate3d(${(p.x * window.innerWidth).toFixed(1)}px, ${(
                p.y * window.innerHeight
              ).toFixed(1)}px, 0)`,
            }}
          >
            {isTouch ? (
              <div
                className="collab-touch-dot"
                style={{
                  borderColor: p.senderColor,
                  background: `${p.senderColor}44`,
                }}
              />
            ) : (
              <svg
                className="collab-cursor-arrow"
                width="20"
                height="20"
                viewBox="0 0 20 20"
                fill="none"
              >
                <path
                  d="M3 2L16.5 9.2L10.4 11.4L7.8 17.5L3 2Z"
                  fill={p.senderColor}
                  stroke="#0b0f17"
                  strokeWidth="1.4"
                  strokeLinejoin="round"
                />
              </svg>
            )}
            <span
              className="collab-cursor-nameplate"
              style={{ backgroundColor: p.senderColor }}
            >
              {p.senderName}
            </span>
          </div>
        );
      })}
    </div>
  );
}
