import initSql from "../migrations/0001_init.sql?raw";
import usersSql from "../migrations/0002_users.sql?raw";
import growthSql from "../migrations/0003_growth.sql?raw";
import analyticsSql from "../migrations/0004_analytics.sql?raw";
import submissionsSql from "../migrations/0005_submissions.sql?raw";
import packageInfoSql from "../migrations/0006_package_info.sql?raw";
import updatesSql from "../migrations/0007_submission_updates.sql?raw";
import emailSignupSql from "../migrations/0008_email_signup.sql?raw";

export const SCHEMA_SQL: string = `${initSql}\n${usersSql}\n${growthSql}\n${analyticsSql}\n${submissionsSql}\n${packageInfoSql}\n${updatesSql}\n${emailSignupSql}`;
