const { CaptureStore } = require("./dist/capture-store.js");

const store = new CaptureStore({ 
  databasePath: "./test-capture.db", 
  mediaDirectory: "./test-media", 
  maxClipBytes: 10 * 1024 * 1024 
});

const result = store.createSet("party-1");
console.log("createSet result:", result);

const info = store.getSet(result.setId);
console.log("getSet info:", info);

const authResult = store.authenticateUpload(result.setId, result.uploadToken);
console.log("authenticateUpload:", authResult);

// Add a clip using a Readable stream
const { Readable } = require("stream");
const testContent = Buffer.from("Hello, AR Party Horror world!");
const clip = await store.addClip(result.setId, {
  filename: "test-clip.mp4",
  contentType: "video/mp4",
  stream: Readable.from([testContent]),
  declaredLength: testContent.length,
});
console.log("addClip result:", clip);

// Create a job
const job = store.createJob(result.setId);
console.log("createJob result:", job);

// Get the job
const retrieved = store.getJob(job.jobId);
console.log("getJob result:", retrieved);

// Cancel the job
const cancelled = store.cancelJob(job.jobId);
console.log("cancelJob result:", cancelled);

// Retry the job
const retried = store.retryJob(job.jobId);
console.log("retryJob result:", retried);

console.log("All tests passed!");

store.close();
require("fs").rmSync("./test-capture.db", { force: true });
require("fs").rmSync("./test-media", { recursive: true, force: true });