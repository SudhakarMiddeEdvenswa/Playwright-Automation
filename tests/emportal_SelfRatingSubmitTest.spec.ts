import { test, expect } from "@playwright/test";
import path from "path";
import dotenv from "dotenv";

import { LoginPage } from "./pages/LoginPage";
import { SelfRatingPage } from "./pages/SelfRatingPage";
import {
  selfRatingSections,
  selfRatingPeriod,
  ratingProjects,
  saveRating,
  submitRating,
  minWordsForStars,
  wordCount,
} from "../utils/selfRatingData";

dotenv.config();

// EmPortal 2.0 prod: https://edvenswatech.emportal.me/ (no CAPTCHA, "Sign In").
const baseURL = process.env.BASE_URL ?? "https://edvenswatech.emportal.me/";
const username = process.env.USER ?? "";
const password = process.env.PASSWORD ?? "";

test.describe("EmPortal 2.0 self-rating submission", () => {
  test.use({ viewport: { width: 1920, height: 1080 } });
  test.setTimeout(180_000);

  // Guard the test data itself: every comment must satisfy EmPortal's minimum
  // word count for its rating, otherwise the form cannot be submitted.
  test("Rating comments meet the minimum word count for their stars", () => {
    for (const section of selfRatingSections) {
      for (const c of section.criteria) {
        const min = minWordsForStars(c.stars);
        expect(
          wordCount(c.comment),
          `"${c.title}" (${c.stars} stars) needs >= ${min} words.`
        ).toBeGreaterThanOrEqual(min);
      }
    }
  });

  test("Fill the self-rating form for the configured period", async ({
    page,
  }) => {
    if (!username || !password) {
      throw new Error("USER and PASSWORD environment variables must be set.");
    }

    // 1. Login (no CAPTCHA in EmPortal 2.0).
    const loginPage = new LoginPage(page);
    await loginPage.navigate(baseURL);
    await loginPage.login(username, password);
    await loginPage.submitLogin();
    await loginPage.waitForLogin();

    const ratingPage = new SelfRatingPage(page);

    // 2. Loop through each configured project and fill its self-rating.
    for (let p = 0; p < ratingProjects.length; p++) {
      const project = ratingProjects[p];
      console.log(
        `\n=== Rating project ${p + 1}/${ratingProjects.length}: ${project} ===`
      );

      // Navigate to My Ratings for each project (re-navigates to reset filters).
      await ratingPage.navigateToMyRatings();
      await ratingPage.openRatingPeriod(
        selfRatingPeriod.periodStart,
        selfRatingPeriod.periodEnd,
        project
      );

      // 3. Guard: a submitted period is read-only and cannot be filled.
      if (await ratingPage.isReadOnly()) {
        console.log(
          `Project "${project}" period ${selfRatingPeriod.periodStart} is already submitted - skipping.`
        );
        continue;
      }

      // 4. Fill each section, advancing with Next between sections.
      for (let i = 0; i < selfRatingSections.length; i++) {
        const section = selfRatingSections[i];

        const shownName = await ratingPage.getCurrentSectionName();
        expect(
          shownName,
          `[${project}] Expected section "${section.name}" but the form shows "${shownName}".`
        ).toBe(section.name);

        await ratingPage.fillCurrentSection(section);
        console.log(
          `[${project}] Filled section ${i + 1}/${selfRatingSections.length}: ${section.name}`
        );

        if (i < selfRatingSections.length - 1) {
          await ratingPage.clickNext();
        }
      }

      // 5. Capture proof of the completed form.
      const screenshotName = `self-rating-filled-${project.replace(/\s+/g, "-").toLowerCase()}.png`;
      await page.screenshot({
        path: path.join(__dirname, screenshotName),
        fullPage: true,
      });

      // 6. Persist only when explicitly requested.
      if (saveRating) {
        await ratingPage.saveDraft();
        console.log(`[${project}] Self-rating saved as draft.`);
      } else {
        console.log(
          `[${project}] SAVE_RATING not set - form filled but NOT saved (safe mode).`
        );
      }

      if (submitRating) {
        await ratingPage.submit();
        const submitScreenshot = `self-rating-submitted-${project.replace(/\s+/g, "-").toLowerCase()}.png`;
        await page.screenshot({
          path: path.join(__dirname, submitScreenshot),
          fullPage: true,
        });
        console.log(`[${project}] Self-rating submitted.`);
      } else {
        console.log(
          `[${project}] SUBMIT_RATING not set - appraisal NOT submitted (safe mode).`
        );
      }
    }
  });
});
