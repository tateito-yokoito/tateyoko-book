import React, { useEffect, useState } from "react";

export default function InterviewProductionReview({ accessToken }) {
  const [connection, setConnection] = useState({});
  useEffect(() => {
    const controller = new AbortController();
    setConnection({});
    fetch("/__interview_test_session", {
      method: "POST", headers: { Authorization: `Bearer ${accessToken}` },
      signal: controller.signal,
    }).then(async (response) => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setConnection({ worker: data.worker });
    }).catch((error) => {
      if (!controller.signal.aborted) setConnection({ error: error.message });
    });
    return () => controller.abort();
  }, [accessToken]);

  if (connection.error) return <p role="alert">{connection.error}</p>;
  if (!connection.worker) return <p role="status">処理端末に接続しています…</p>;
  return (
    <iframe
      title="インタビュー制作 TEST"
      src={connection.worker}
      referrerPolicy="no-referrer"
      className="w-full rounded-xl bg-white"
      style={{ minHeight: "calc(100vh - 160px)", border: 0 }}
    />
  );
}
