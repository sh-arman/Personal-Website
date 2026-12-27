-- Two optional parts of a project's page, and a category of its own for web applications.
ALTER TABLE projects ADD COLUMN problem TEXT CHECK (problem IS NULL OR json_valid(problem));
ALTER TABLE projects ADD COLUMN implementation TEXT CHECK (implementation IS NULL OR json_valid(implementation));

-- The seven Laravel applications. One that was given another category in the dashboard is left alone.
UPDATE projects SET category = 'Web application'
WHERE category = 'Software application' AND id IN ('503f7e14-e1de-51d9-9c83-5d2d1f8eacd4', '2b0674f2-3c70-5bae-ae06-cfa0a1b8206e', 'c2f6be63-1815-543c-aa84-477eba5e53db', '0ee1559c-1de3-56b8-ba31-541b8273bb77', '077732dc-818e-575b-8478-d6d46a623507', '66089294-6bd1-5518-9342-ce80dceb5dc7', '89cae735-513f-5564-ab56-7d15ff0be249');
UPDATE projects SET published_data = json_set(published_data, '$.category', 'Web application')
WHERE json_extract(published_data, '$.category') = 'Software application' AND id IN ('503f7e14-e1de-51d9-9c83-5d2d1f8eacd4', '2b0674f2-3c70-5bae-ae06-cfa0a1b8206e', 'c2f6be63-1815-543c-aa84-477eba5e53db', '0ee1559c-1de3-56b8-ba31-541b8273bb77', '077732dc-818e-575b-8478-d6d46a623507', '66089294-6bd1-5518-9342-ce80dceb5dc7', '89cae735-513f-5564-ab56-7d15ff0be249');
