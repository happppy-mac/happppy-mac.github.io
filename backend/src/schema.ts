import initSql from "../migrations/0001_init.sql?raw";
import usersSql from "../migrations/0002_users.sql?raw";

export const SCHEMA_SQL: string = `${initSql}\n${usersSql}`;
