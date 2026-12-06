import { Flex, Text } from "@radix-ui/themes";
import { useTranslation } from "react-i18next";
import { getBarcodeImageSource } from "../../utils/barcode";

const SIZES = {
  large: { qr: 280, code128: 360 },
  compact: { qr: 160, code128: 280 },
};

// One ticket layout for the booking confirmation, the appointment list and the details page:
// large QR first, then the Code 128 image, then the token text.
const AppointmentTicket = ({ appointment, size = "large" }) => {
  const { t } = useTranslation();
  const { qr, code128 } = SIZES[size] ?? SIZES.large;
  const qrImage = getBarcodeImageSource(null, appointment?.barcodeImages, "qr");
  const code128Image = getBarcodeImageSource(
    appointment?.barcodeImage,
    appointment?.barcodeImages,
    "code128"
  );
  const token = appointment?.barcodeToken || appointment?.barcode;

  return (
    <Flex direction="column" align="center" gap="3" data-testid="appointment-ticket">
      {qrImage && (
        <img
          src={qrImage}
          alt={t("appointment.qrCode")}
          style={{ width: "100%", maxWidth: qr, aspectRatio: "1 / 1", imageRendering: "pixelated" }}
        />
      )}
      {code128Image && (
        <img
          src={code128Image}
          alt={t("appointment.barcode")}
          style={{ width: "100%", maxWidth: code128 }}
        />
      )}
      {token && (
        <Text dir="ltr" size="3" weight="bold" style={{ fontFamily: "monospace", letterSpacing: "0.05em" }}>
          {token}
        </Text>
      )}
    </Flex>
  );
};

export default AppointmentTicket;
