# Customer and Driver guided tour

The source branch `fix/legal-register-selected-pdf-20261210` now includes a shared interactive guided-tour experience for the Customer and Driver apps.

- Adds a first-visit welcome dialog on each sign-in homepage with **Take a Tour** and **Skip**.
- Adds a persistent **Take a Tour** control on the sign-in page and workspace so visitors can replay the tour.
- Starting from sign-in enters the existing Guest Preview mode, which does not access account data.
- The guided tour moves through the real Customer or Driver workspace pages, highlights the relevant page section, and explains the feature.
- Includes Back, Next, Skip Tour and Finish controls, mobile styling, keyboard Escape support and reduced-motion handling.
- Customer and Driver tour steps are separately configured.
- Changes are limited to the shared tour assets and the two app entry points. No sign-in, booking, dispatch, payments, Zendesk or production configuration is changed.
- Publish only to the isolated GitHub Pages staging environment. Do not deploy production.
