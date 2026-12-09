import { NextResponse } from "next/server";

export function GET() {
  return NextResponse.json({
    status: "ok",
    service: "classtalk-lens-web",
    stage: "mvp-foundation",
  });
}
