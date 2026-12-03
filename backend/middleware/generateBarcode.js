const {
  generateBarcodeImages,
  generateBarcodeToken,
} = require("../services/barcodeService");

module.exports = async function (req, res, next) {
  //text Barcode
  const barcodeText = generateBarcodeToken();
  const barcodeImages = await generateBarcodeImages(barcodeText);

  //add to req to use in controller
  req.barcodeData = {
    barcodeText,
    barecodeImage: barcodeImages.code128,
    barcodeImages,
  };
  //console.log(req.barcodeData);

  next();
};
