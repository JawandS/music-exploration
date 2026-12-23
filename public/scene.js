// One fullscreen artwork plane and four twisted strips. Each pair of vertices
// spans a cross section of the strip, with perspective division after rotation.
const vertex=`#version 300 es
uniform float time, travel, energy, bass, band;
out vec3 surface;
out vec2 uv;

void main() {
  int n=gl_VertexID;
  if(band<0.) {
    uv=vec2((n<<1)&2,n&2);
    gl_Position=vec4(uv*2.-1.,.99,1.);
    surface=vec3(0.);
    return;
  }
  float x=(float(n/2)/160.-.5)*3.4;
  float side=float(gl_InstanceID+n%2)*.25-1.;
  float seed=band*2.24;
  float phase=time*.24+travel*.26;
  float bend=x*2.85+seed+phase*cos(band*3.);
  float twist=x*3.7+seed*1.5+phase*.63+sin(bend*.7);
  float radius=(.16+.085*energy+.08*bass)*(1.+.24*cos(bend+time*.19));
  float y=.84-band*.56+(.22+energy*.1)*sin(bend)+.12*cos(x*5.-phase*.7+seed);
  float z=.34*cos(bend*.8+seed)+.16*sin(time*.31+seed)+.24*bass;
  vec3 p=vec3(x,y+side*radius*cos(twist),z+side*radius*sin(twist));
  float camera=.16*sin(.113*time);
  p.xz=mat2(cos(camera),sin(camera),-sin(camera),cos(camera))*p.xz;
  // Smooth tangent across each twist, independent of triangle boundaries.
  float dt=3.7+1.995*cos(bend*.7);
  vec3 tangent=vec3(1.,(.22+energy*.1)*2.85*cos(bend)-.6*sin(x*5.-phase*.7+seed)
      -side*radius*dt*sin(twist),-.7752*sin(bend*.8+seed)+side*radius*dt*cos(twist));
  surface=cross(tangent,vec3(0.,cos(twist),sin(twist)));
  surface.xz=mat2(cos(camera),sin(camera),-sin(camera),cos(camera))*surface.xz;
  uv=vec2(x,side);
  gl_Position=vec4(p.xy,-.46*p.z,1.-.32*p.z);
}`

const fragment=`#version 300 es
precision highp float;
uniform float time, band, hit, light, amount;
uniform vec2 size, ratios;
uniform sampler2D sleeve, preview;
uniform vec3 first, second, third;
in vec3 surface;
in vec2 uv;
out vec4 pixel;

vec3 backdrop(sampler2D image,float ratio,vec2 point) {
  vec3 paper=mix(vec3(.07,.075,.1),vec3(1.,.97,.91),light);
  if(ratio==0.) return paper;
  float fit=size.x/size.y/ratio;
  vec2 span=min(vec2(fit,1./fit),1.)*(.88+.06*cos(time*.096));
  vec2 drift=vec2(sin(time*.116),cos(time*.081))*.46;
  vec3 art=texture(image,.5+(point-.5)*span+drift*(1.-span)).rgb;
  return mix(paper,art,.58);
}

void main() {
  vec2 screen=gl_FragCoord.xy/size;
  if(band<0.) {
    vec2 p=vec2(screen.x,1.-screen.y);
    vec3 base=backdrop(sleeve,ratios.x,p);
    if(amount>0.) base=mix(base,backdrop(preview,ratios.y,p),amount);
    pixel=vec4(base,1.);
    return;
  }
  vec3 normal=normalize(surface);
  if(normal.z<0.) normal=-normal;
  float depth=(.5-gl_FragCoord.z)*4.;
  vec3 lamp=normalize(vec3(sin(time*.32),.65*cos(time*.21),.86));
  float spec=pow(max(dot(normal,lamp),0.),18.);
  float rim=pow(1.-abs(normal.z),2.);
  float seam=smoothstep(.88,.99,abs(uv.y));
  float lines=pow(.5+.5*cos(uv.y*31.),8.);
  float hue=.5+.5*sin(time*.125+band*2.+uv.x*2.);
  vec3 dye=mix(mix(first,second,hue),third,.4+.36*cos(uv.x+time*.18+band));
  float gloss=spec*.92+rim*.78+seam*.75+lines*(.08+.28*hit);
  vec3 silk=dye*(.55+.33*depth+.24*dot(normal,lamp)+.2*light);
  pixel=vec4(mix(silk,vec3(1.,.97,.86),min(1.,gloss)),.76+.1*depth+.13*seam);
}`

function palette(hues) {
  const tones=hues || [188,322,37]
  return [0,1,2].map(i=>[0,4,2].map(k=>{
    const v=(k+tones[i%tones.length]/60)%6
    return .12+.86*Math.max(0,Math.min(v,4-v,1))
  }))
}

export function scene(canvas) {
  const gl=canvas.getContext('webgl2',{alpha:false,antialias:false,powerPreference:'low-power'})
  if (!gl) return
  const program=gl.createProgram()
  for (const [kind,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]) {
    const shader=gl.createShader(kind)
    gl.shaderSource(shader,source)
    gl.compileShader(shader)
    gl.attachShader(program,shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) {
    gl.deleteProgram(program)
    throw Error('Artwork shaders unavailable')
  }
  gl.useProgram(program)
  const uniforms={}
  for (let i=0;i<gl.getProgramParameter(program,gl.ACTIVE_UNIFORMS);i++) {
    const {name}=gl.getActiveUniform(program,i)
    uniforms[name]=gl.getUniformLocation(program,name)
  }
  const slots=['sleeve','preview'].map((name,i)=>{
    gl.uniform1i(uniforms[name],i)
    return {texture:gl.createTexture(),item:undefined,colors:palette()}
  })
  function upload(item,index) {
    const slot=slots[index]
    if (slot.item===item) return
    slot.item=item
    slot.colors=palette(item?.hues)
    gl.activeTexture(gl.TEXTURE0+index)
    gl.bindTexture(gl.TEXTURE_2D,slot.texture)
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE)
    if (item) gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,item.image)
    else gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4))
  }
  gl.enable(gl.DEPTH_TEST)
  gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA)
  return {
    draw(current,next,amount,dark,time,energy,bass,hit,travel) {
      upload(current,0)
      upload(next,1)
      const u=uniforms
      gl.viewport(0,0,canvas.width,canvas.height)
      gl.uniform2f(u.size,canvas.width,canvas.height)
      gl.uniform2f(u.ratios,current?.ratio || 0,next?.ratio || 0)
      for (const [key,value] of Object.entries({amount,time,energy,bass,hit,travel,light:dark ? 0 : 1}))
        gl.uniform1f(u[key],value)
      for (const [i,name] of ['first','second','third'].entries()) {
        gl.uniform3fv(u[name],slots[0].colors[i].map((v,j)=>v+(slots[1].colors[i][j]-v)*amount))
      }
      gl.clear(gl.DEPTH_BUFFER_BIT)
      gl.disable(gl.BLEND)
      gl.uniform1f(u.band,-1)
      gl.drawArrays(gl.TRIANGLES,0,3)
      gl.enable(gl.BLEND)
      for (let band=0;band<4;band++) {
        gl.uniform1f(u.band,band)
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,322,8)
      }
    },
    dispose() {
      for (const slot of slots) gl.deleteTexture(slot.texture)
      gl.deleteProgram(program)
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    }
  }
}
