import { useEffect, useRef, useState } from "react";
import { Card, Flex, Text } from "@radix-ui/themes";
import { useTranslation } from "react-i18next";

const WANTED_FORMATS = ["qr_code", "code_128"];
const SCAN_INTERVAL_MS = 250;
const SAME_CODE_COOLDOWN_MS = 3000;

const isSupported = () =>
  typeof window !== "undefined" &&
  "BarcodeDetector" in window &&
  Boolean(navigator.mediaDevices?.getUserMedia);

const createDetector = async () => {
  const Detector = window.BarcodeDetector;
  let formats = WANTED_FORMATS;
  if (typeof Detector.getSupportedFormats === "function") {
    const supported = await Detector.getSupportedFormats();
    formats = WANTED_FORMATS.filter((format) => supported.includes(format));
  }
  if (formats.length === 0) return null;
  return new Detector({ formats });
};

const errorStatus = (error) =>
  error?.name === "NotAllowedError" || error?.name === "SecurityError"
    ? "denied"
    : error?.name === "NotFoundError" || error?.name === "OverconstrainedError"
      ? "noCamera"
      : "error";

/**
 * Reads QR / Code 128 codes from the webcam with the native BarcodeDetector API.
 * The camera stream is stopped when the component unmounts.
 */
const CameraScanner = ({ onDetected }) => {
  const { t } = useTranslation();
  const videoRef = useRef(null);
  const onDetectedRef = useRef(onDetected);
  const [status, setStatus] = useState(() => (isSupported() ? "starting" : "unsupported"));

  useEffect(() => {
    onDetectedRef.current = onDetected;
  }, [onDetected]);

  useEffect(() => {
    if (!isSupported()) return undefined;

    let cancelled = false;
    let stream = null;
    let timer = null;
    let busy = false;
    let lastCode = null;
    let lastAt = 0;

    const stop = () => {
      cancelled = true;
      if (timer) window.clearInterval(timer);
      stream?.getTracks().forEach((track) => track.stop());
      if (videoRef.current) videoRef.current.srcObject = null;
    };

    const start = async () => {
      try {
        const detector = await createDetector();
        if (cancelled) return;
        if (!detector) {
          setStatus("unsupported");
          return;
        }
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play?.();
        }
        if (cancelled) return;
        setStatus("scanning");
        timer = window.setInterval(async () => {
          const current = videoRef.current;
          if (busy || cancelled || !current || current.readyState < 2) return;
          busy = true;
          try {
            const codes = await detector.detect(current);
            const value = codes?.find((code) => code?.rawValue)?.rawValue?.trim();
            const now = Date.now();
            if (value && !cancelled && (value !== lastCode || now - lastAt > SAME_CODE_COOLDOWN_MS)) {
              lastCode = value;
              lastAt = now;
              onDetectedRef.current?.(value);
            }
          } catch {
            // A frame that cannot be decoded is ignored; the next tick retries.
          } finally {
            busy = false;
          }
        }, SCAN_INTERVAL_MS);
      } catch (error) {
        if (!cancelled) setStatus(errorStatus(error));
      }
    };

    start();
    return stop;
  }, []);

  const message = {
    starting: "scanner.cameraStarting",
    scanning: "scanner.cameraScanning",
    unsupported: "scanner.cameraUnsupported",
    denied: "scanner.cameraDenied",
    noCamera: "scanner.cameraNotFound",
    error: "scanner.cameraError",
  }[status];
  const isProblem = ["unsupported", "denied", "noCamera", "error"].includes(status);

  return (
    <Card mb="3" className="camera-scanner">
      <Flex direction="column" gap="2">
        {!isProblem && (
          <video
            ref={videoRef}
            className="camera-scanner__video"
            muted
            playsInline
            aria-label={t("scanner.camera")}
            style={{ inlineSize: "100%", maxInlineSize: "480px", borderRadius: "8px" }}
          />
        )}
        <Text color={isProblem ? "red" : "gray"} role={isProblem ? "alert" : "status"}>
          {t(message)}
        </Text>
      </Flex>
    </Card>
  );
};

export default CameraScanner;
