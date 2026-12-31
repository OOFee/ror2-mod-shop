// Adds the mod to a copy of the game. Usage: osascript -l JavaScript add-mod.js <data folder> <dll>
ObjC.import("Foundation");
function run([data, dll]) {
  const read = f => {
    const text = $.NSString.stringWithContentsOfFileEncodingError(f, $.NSUTF8StringEncoding, null);
    if (text.isNil()) throw new Error("can't read " + f);
    return JSON.parse(text.js);
  };
  const write = (f, value) => {
    if (!$(JSON.stringify(value)).writeToFileAtomicallyEncodingError(f, true, $.NSUTF8StringEncoding, null)) throw new Error("can't write " + f);
  };
  const name = "ArtifactOfThought", file = name + ".dll";
  const namesFile = data + "/ScriptingAssemblies.json", startsFile = data + "/RuntimeInitializeOnLoads.json";
  const names = read(namesFile), starts = read(startsFile);
  if (!names.names.includes(file)) { names.names.push(file); names.types.push(16); }
  starts.root = starts.root.filter(s => s.assemblyName !== name);
  starts.root.push({ assemblyName: name, nameSpace: name, className: "Bootstrap", methodName: "Init", loadTypes: 1, isUnityClass: false });
  if (!$.NSFileManager.defaultManager.copyItemAtPathToPathError(dll, data + "/Managed/" + file, null)) throw new Error("can't copy the mod");
  write(namesFile, names);
  write(startsFile, starts);
}
