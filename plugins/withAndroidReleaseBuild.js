const { withAppBuildGradle } = require('expo/config-plugins');

const signingConfigsBlock = `    signingConfigs {
        debug {
            storeFile file('debug.keystore')
            storePassword 'android'
            keyAlias 'androiddebugkey'
            keyPassword 'android'
        }
        release {
            if (project.hasProperty('MYAPP_UPLOAD_STORE_FILE')) {
                storeFile file(MYAPP_UPLOAD_STORE_FILE)
                storePassword MYAPP_UPLOAD_STORE_PASSWORD
                keyAlias MYAPP_UPLOAD_KEY_ALIAS
                keyPassword MYAPP_UPLOAD_KEY_PASSWORD
            } else {
                initWith signingConfigs.debug
                logger.warn("No upload-key properties configured; release builds use the debug key.")
            }
        }
    }`;

const localReleaseSigningGuard = `
// local-release-signing-required
if (System.getenv('CI') != '1' && !project.hasProperty('MYAPP_UPLOAD_STORE_FILE')) {
    tasks.matching { it.name in ['assembleRelease', 'bundleRelease'] }.configureEach {
        doFirst {
            throw new GradleException('Configure MYAPP_UPLOAD_* in ~/.gradle/gradle.properties to create a locally signed release.')
        }
    }
}`;

function findMatchingBrace(contents, openBraceIndex) {
  let depth = 0;

  for (let index = openBraceIndex; index < contents.length; index += 1) {
    if (contents[index] === '{') {
      depth += 1;
    } else if (contents[index] === '}') {
      depth -= 1;
      if (depth === 0) {
        return index;
      }
    }
  }

  throw new Error('Unclosed block in android/app/build.gradle');
}

function findBlocks(contents, name) {
  const pattern = new RegExp(`^[\\t ]*${name}\\s*\\{`, 'gm');
  const blocks = [];
  let match;

  while ((match = pattern.exec(contents)) !== null) {
    const openBraceIndex = match.index + match[0].lastIndexOf('{');
    const closeBraceIndex = findMatchingBrace(contents, openBraceIndex);
    blocks.push({
      start: match.index,
      openBraceIndex,
      end: closeBraceIndex + 1,
      indent: match[0].match(/^[\t ]*/)[0],
    });
    pattern.lastIndex = closeBraceIndex + 1;
  }

  return blocks;
}

function configureSigningConfigs(contents) {
  const blocks = findBlocks(contents, 'signingConfigs');
  let updated = contents;

  for (let index = blocks.length - 1; index >= 0; index -= 1) {
    const block = blocks[index];
    updated =
      updated.slice(0, block.start) +
      (index === 0 ? signingConfigsBlock : '') +
      updated.slice(block.end);
  }

  if (blocks.length === 0) {
    const [buildTypes] = findBlocks(updated, 'buildTypes');
    if (!buildTypes) {
      throw new Error('Could not find buildTypes in android/app/build.gradle');
    }
    updated =
      updated.slice(0, buildTypes.start) +
      signingConfigsBlock +
      '\n' +
      updated.slice(buildTypes.start);
  }

  return updated;
}

function configureReleaseBuildType(contents) {
  const [buildTypes] = findBlocks(contents, 'buildTypes');
  if (!buildTypes) {
    throw new Error('Could not find buildTypes in android/app/build.gradle');
  }

  const bodyStart = buildTypes.openBraceIndex + 1;
  const buildTypesBody = contents.slice(bodyStart, buildTypes.end - 1);
  const pattern = /^[\t ]*release\s*\{/gm;
  const blocks = [];
  let match;

  while ((match = pattern.exec(buildTypesBody)) !== null) {
    const openBraceIndex = bodyStart + match.index + match[0].lastIndexOf('{');
    const closeBraceIndex = findMatchingBrace(contents, openBraceIndex);
    blocks.push({
      start: bodyStart + match.index,
      end: closeBraceIndex + 1,
      indent: match[0].match(/^[\t ]*/)[0],
      body: contents.slice(openBraceIndex + 1, closeBraceIndex),
    });
    pattern.lastIndex = closeBraceIndex - bodyStart + 1;
  }

  if (blocks.length === 0) {
    throw new Error('Could not find release buildType in android/app/build.gradle');
  }

  const indent = blocks[0].indent;
  const propertyIndent = `${indent}    `;
  const newline = contents.includes('\r\n') ? '\r\n' : '\n';
  const properties = blocks
    .flatMap(block => block.body.split(/\r?\n/))
    .filter(line => !/^\s*signingConfig\s*=?\s*signingConfigs\.(debug|release)\b/.test(line))
    .map(line => line.trim())
    .filter(Boolean);
  const releaseBuildType = [
    `${indent}release {`,
    `${propertyIndent}signingConfig signingConfigs.release`,
    ...properties.map(line => `${propertyIndent}${line}`),
    `${indent}}`,
  ].join(newline);

  let updated = contents;
  for (let index = blocks.length - 1; index >= 0; index -= 1) {
    const block = blocks[index];
    updated =
      updated.slice(0, block.start) +
      (index === 0 ? releaseBuildType : '') +
      updated.slice(block.end);
  }

  return updated;
}

function requireLocalUploadKey(contents) {
  if (contents.includes('// local-release-signing-required')) {
    return contents;
  }
  return `${contents.trimEnd()}${localReleaseSigningGuard}\n`;
}

module.exports = config =>
  withAppBuildGradle(config, modConfig => {
    let contents = configureSigningConfigs(modConfig.modResults.contents);
    contents = configureReleaseBuildType(contents);
    contents = requireLocalUploadKey(contents);
    modConfig.modResults.contents = contents;
    return modConfig;
  });
