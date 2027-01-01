import { ImageResponse } from "next/og";

export const alt = "ApplyReach - organize professor outreach and job application emails";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: "76px",
          background: "linear-gradient(135deg, #f7f6f3 0%, #ffffff 60%, #e6f1eb 100%)",
          color: "#1c1b19",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
          <div
            style={{
              width: "42px",
              height: "42px",
              borderRadius: "12px",
              background: "#1f5f4a",
            }}
          />
          <div style={{ display: "flex", fontSize: "30px", fontWeight: 600 }}>
            Apply<span style={{ color: "#1f5f4a" }}>Reach</span>
          </div>
        </div>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            marginTop: "54px",
            fontSize: "62px",
            lineHeight: 1.12,
            fontWeight: 600,
          }}
        >
          <span>Thoughtful outreach,</span>
          <span>organized in one place.</span>
        </div>
        <div style={{ marginTop: "24px", fontSize: "26px", color: "#6b6862" }}>
          Professor outreach and job application email tracking
        </div>
      </div>
    ),
    size,
  );
}
