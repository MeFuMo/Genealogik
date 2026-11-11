import assert from 'node:assert/strict'
import { searchPeople } from '../web/src/personSearch.js'

const people = [
  { id: 'a', type: 'person', data: { name: 'María García', subtitle: 'La tejedora', oficio: 'Labradora', notes: 'Secreto' } },
  { id: 'b', type: 'person', data: { name: 'María Pérez', oficio: 'Labradora' } },
  { id: 'c', type: 'person', data: { name: 'José Pérez', oficio: 'Herrero' } },
  { id: 'u', type: 'union', data: { name: 'María', oficio: 'Labradora' } },
]
const before = JSON.stringify(people)
const ids = query => searchPeople(people, query).map(person => person.id)
assert.deepEqual(ids('MARIA'), ['a', 'b'])
assert.deepEqual(ids('labradóra'), ['a', 'b'])
assert.deepEqual(ids('  garcia   LABRADORA '), ['a'])
assert.deepEqual(ids('tejedora'), ['a'])
assert.deepEqual(ids('jose'), ['c'])
assert.deepEqual(ids('secreto'), [], 'Notes are not searched')
assert.deepEqual(ids(''), [])
assert.deepEqual(ids('  '), [])
assert.deepEqual(ids('zzz'), [])
assert.deepEqual(searchPeople([people[2]], 'maria'), [], 'Only the supplied workspace is searched')
assert.equal(JSON.stringify(people), before, 'Searching never modifies the tree')
console.log('Search: all matches, accents/case, names/nicknames/occupations, workspace isolation and no mutation: OK')
