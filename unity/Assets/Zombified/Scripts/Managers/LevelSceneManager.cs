using UnityEngine;
using UnityEngine.SceneManagement;

public class LevelSceneManager : MonoBehaviour
{
    public static LevelSceneManager Instance { get; private set; }

    public string mainMenuSceneName = "MainMenu";
    public string mapScenePrefix = "Map_Level_";

    void Awake()
    {
        if (Instance == null) { Instance = this; DontDestroyOnLoad(gameObject); }
        else Destroy(gameObject);
    }

    public void LoadMapForLevel(int levelIndex)
    {
        if (levelIndex > GameManager.FinalLevel) { LoadMainMenu(); return; }
        string name = mapScenePrefix + levelIndex;
        if (!Application.CanStreamedLevelBeLoaded(name)) { Debug.LogError("[Zombified] Scene '" + name + "' is not in Build Settings. Run Zombified > 1 - Setup Project."); return; }
        Time.timeScale = 1f;
        SceneManager.LoadScene(name);
    }

    public void LoadMainMenu()
    {
        Time.timeScale = 1f;
        PlayerMovement.LockCursor(false);
        SceneManager.LoadScene(mainMenuSceneName);
    }
}
