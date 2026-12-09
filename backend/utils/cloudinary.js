const cloudinary = require("cloudinary");

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

// upload img
const cloudinaryUploadImg = async (fileToUpload, { resourceType = "auto" } = {}) => {
  try {
    const data = await cloudinary.uploader.upload(fileToUpload, {
      resource_type: resourceType,
    });
    return data;
  } catch (err) {
    throw err;
  }
};

// Delete img
// destroy() accepts only image, video or raw; callers that know the type pass it.
const cloudinaryDeleteImg = async (imgId, { resourceType = "auto" } = {}) => {
  try {
    const result = await cloudinary.uploader.destroy(imgId, {
      resource_type: resourceType,
    });
    return result;
  } catch (err) {
    throw err;
  }
};

module.exports = {
  cloudinaryUploadImg,
  cloudinaryDeleteImg,
};
