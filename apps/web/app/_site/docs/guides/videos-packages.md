# Videos and packages

Upload videos and courses made in other tools. They are kept in your own file store.

## Videos

Open **Library**, choose **Add to library**, then **Upload a video**. It is assigned on its own. Inside a module, a video needs an address instead.

- Use **MP4 (H.264)** or **WebM**. Export a `.mov` file as MP4 first.
- An upload can pause and carry on. What was sent is kept for 24 hours.
- The largest file is 20 GiB, unless you change `VIDEO_MAX_BYTES`.

If your own proxy sits in front of the LMS, let it take uploads of 9 MB at a time. For nginx:

```text
client_max_body_size 9m;
proxy_request_buffering off;
proxy_buffering off;
```

## SCORM and cmi5

Upload a zip for SCORM 1.2, SCORM 2004 or cmi5, up to 512 MB, with one lesson in it. These work on your own computer right away. On a real domain, set up their own address first.

1. Pick a separate domain, not a part of your LMS address. A package is a web page with scripts, and this keeps it away from the LMS.
2. Point `*.lms-content.example.net` at the API, with a wildcard certificate.
3. Add both addresses to the settings and start the LMS again.

```dotenv
SCORM_CONTENT_ORIGIN=https://*.lms-content.example.net
LMS_WEB_URL=https://lms.example.com
```

4. Let your proxy take uploads of 512 MB on the API and the web app.

Without a wildcard certificate you can use one plain name. All packages then share it, so do that only when you trust everyone whose packages you upload.

## Replace a package

People in the middle of the course finish on the package they started with. Everyone else gets the new one.
