// Backend/utils/s3.js
// Use AWS SDK v3 so it matches multer-s3 v3
const { S3Client } = require("@aws-sdk/client-s3");

// Support both naming styles from your .env
const accessKeyId =
  process.env.AWS_ACCESS_KEY_ID || process.env.AWS_ACCESS_KEY;
const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY;
const region = process.env.AWS_REGION;

// Support both bucket env names
const S3_BUCKET = process.env.S3_BUCKET || process.env.AWS_BUCKET_NAME;
if (!S3_BUCKET) {
  console.error("❌ S3 bucket env missing. Set S3_BUCKET or AWS_BUCKET_NAME in .env");
}

const s3 = new S3Client({
  region,
  credentials: { accessKeyId, secretAccessKey },
});

console.log(
  "📦 S3 v3 client initialized — Region:",
  region || "[missing]",
  "Bucket:",
  S3_BUCKET ? `[set: ${S3_BUCKET}]` : "[missing]"
);

module.exports = { s3, S3_BUCKET };
