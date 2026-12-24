# Publish the website

This snapshot needs a Node web service because the interface uses same-origin API routes for the public PlayStation artwork and catalog. It cannot be published as a plain static folder without replacing those routes.

## Render Blueprint

1. Put this project folder in a Git repository you control and push it to GitHub.
2. In Render, choose **New → Blueprint** and connect that repository.
3. Render reads `render.yaml`; review the service settings and apply the Blueprint.
4. Once the first deploy is ready, open the HTTPS address Render assigns. For a custom address, add your domain in the Render service settings and follow the DNS values Render displays.
5. To create a desktop website shortcut with the custom icon, run `Create-GamesimuShortcut.ps1 -WebsiteUrl 'https://your-site.example'` after replacing the URL with the live HTTPS address.

The website keeps profiles and simulated purchases in each visitor's browser storage. It does not provide sign-in, cloud saves, real checkout, or real game downloads. The public service serves the interface and fetches public PlayStation catalog artwork; it does not receive the visitor's selected local files.
