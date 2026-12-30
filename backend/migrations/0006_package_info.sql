-- Package inspection summary (JSON) produced when the installer is uploaded.
ALTER TABLE submissions ADD COLUMN package_info TEXT NOT NULL DEFAULT '';
