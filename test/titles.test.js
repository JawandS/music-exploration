import test from 'node:test'
import assert from 'node:assert/strict'
import {titleFor,sharedPage} from '../library.js'

test('public names reject private text, unsafe candidates, references and repeated openings',()=>{
  const prompt='Sing about a train inspired by Glass Lake'
  for (const title of [null,{},'','Glass Lake','Amber Horizon','Ambient','<b>Title</b>','Line\nbreak','555 123 4567',
    'example.org','email@home.org',prompt,'Sing about a train','Forget the Number','x'.repeat(73)]) {
    const plan={titles:[title,'Hold the Last Car'],references:['Glass Lake']}
    assert.equal(titleFor(prompt,plan,[{title:'Forget the Road'}]),'Hold the Last Car')
  }
  const first={title:'Hold the Last Car'}
  assert.equal(titleFor(prompt,{titles:[first.title,'No Stop at Dawn']},[first]),'No Stop at Dawn')
  assert.equal(titleFor(prompt,null,[first]),'Recording 2')
  assert.equal(titleFor('A swing tune titled “¿Qué hora es?”',{titles:['Other']},[]),'¿Qué hora es?')
})

test('legacy title lookup and dynamic HTML are safe',()=>{
  const page=title=>sharedPage({title,id:'fixture'}).toString()
  assert.match(page('Ruby Moon · ABCD'),/<h1>Ruby Moon<\/h1>/)
  assert.doesNotMatch(page('</title><script>abc</script>'),/<script>/)
  assert.match(page('L’été & l’hiver'),/L’été &amp; l’hiver/)
})

test('private dedications and negative examples never become explicit titles',()=>{
  for (const input of ['Write a song for my daughter named "Jane Example" about her private diagnosis',
    'Do not use the title "Jane Example" in public','Avoid the song titled "Jane Example"']) {
    assert.equal(titleFor(input,{titles:['Jane Example','Paper Birds']},[]),'Paper Birds')
    assert.equal(titleFor(input,null,[]),'Recording 1')
  }
})
