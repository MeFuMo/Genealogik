/** Independent parser/type validation using gedcom7code/js-gedcom and the
 * FamilySearch/GEDCOM-registries schema. Pass their local directory as argument.
 * External tooling is optional and is never bundled with the application.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { resolve, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const repository = fileURLToPath(new URL('../', import.meta.url))
const directory = resolve(process.argv[2] || join(repository, 'server/build/gedcom-validator'))
const { GEDCStruct, g5ConfGEDC, g7ConfGEDC } = await import(pathToFileURL(join(directory, 'gedcstruct.js')))
const { G7Lookups } = await import(pathToFileURL(join(directory, 'g7lookups.js')))
const { G7Dataset } = await import(pathToFileURL(join(directory, 'g7structure.js')))
const schema = JSON.parse(readFileSync(join(directory, 'g7validation.json'), 'utf8'))
const generated = spawnSync(join(repository, '.venv/Scripts/python.exe'), ['-X', 'utf8', '-c', `
import json
from tests.gedcom_export_test import sample_graph
from server.gedcom_export import create_export, serialize
cases=[]
for version in ('5.5.1','7.0'):
    for scope in ('all','ancestors','descendants','both'):
        file,_,_=create_export(sample_graph(),'fixture','tests',version=version,root='root',scope=scope)
        with file: cases.append(dict(version=version,name=scope,document=file.read().decode('utf-8')))
    cases.append(dict(version=version,name='empty',document=serialize(dict(name='',nodes=[],edges=[]),version).decode('utf-8')))
g=sample_graph()
g['nodes'][3]['data']['images']=['media/f%C3%B3to%20%231.png']
g['nodes'][3]['data']['birth']['date']='antes de 1900'
g['nodes'][2]['data']['kind']='lovers'
g['nodes'][5]['data'].update(kind='other',date='')
cases.append(dict(version='7.0',name='media-and-unusual-dates',document=serialize(g,'7.0').decode('utf-8')))
print(json.dumps(cases,ensure_ascii=False))
`], { cwd: repository, encoding: 'utf8', windowsHide: true, maxBuffer: 8 * 1024 * 1024 })
assert.equal(generated.status, 0, generated.stderr)
for (const { version, name, document } of JSON.parse(generated.stdout)) {
  const errors = [], warnings = []
  const tree = GEDCStruct.fromString(document, version === '7.0' ? g7ConfGEDC : g5ConfGEDC, error => errors.push(error))
  if (version === '7.0') {
    const lookup = new G7Lookups(schema, error => errors.push(error), warning => warnings.push(warning))
    G7Dataset.fromGEDC(tree, lookup).validate()
  }
  assert.deepEqual(errors, [], `${version}/${name}: ${errors.join('\n')}`)
  // This validator has no FilePath checker yet; ZIP path existence, encoding and
  // containment are checked separately in gedcom_export_test.py.
  const uncheckedFilePath = 'parser does not understand datatype https://gedcom.io/terms/v7/type-FilePath; leaving as-is'
  assert.deepEqual(warnings.filter(warning => warning !== uncheckedFilePath), [], `${version}/${name}: ${warnings.join('\n')}`)
}
console.log('Independent GEDCOM reader: 5.5.1 and 7.0 syntax/pointers; GEDCOM 7 schema, cardinality, types and enums: OK (11 datasets)')
